from collections.abc import AsyncIterator
from io import BytesIO
import json
import logging
import math
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from threading import BoundedSemaphore

import cv2
import numpy as np
from anyio import CancelScope
from fastapi import HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from PIL.Image import open as open_image
from starlette.concurrency import run_in_threadpool
from starlette.responses import StreamingResponse
from starlette.types import Receive, Scope, Send

from weld_api.inference import Detector

logger = logging.getLogger(__name__)

IMAGE_LIMIT = 12 * 1024 * 1024
VIDEO_LIMIT = 64 * 1024 * 1024
VIDEO_SECONDS = 60
VIDEO_FRAMES = 1800
VIDEO_PIXELS = 1920 * 1080
IMAGE_PIXELS = 24_000_000
IMAGE_FORMATS = ("JPEG", "PNG", "WEBP")


def decode_image(file: UploadFile):
    data = file.file.read(IMAGE_LIMIT + 1)
    if len(data) > IMAGE_LIMIT:
        raise HTTPException(413, "Images must be 12 MB or smaller.")
    try:
        # Use Pillow's decoder captured before Ultralytics enables its HEIF plugin hook.
        with open_image(BytesIO(data), formats=IMAGE_FORMATS) as image:
            if getattr(image, "is_animated", False):
                raise HTTPException(415, "Choose a still JPEG, PNG, or WebP image.")
            if image.width * image.height > IMAGE_PIXELS:
                raise HTTPException(422, "Images must be 24 megapixels or smaller.")
            rgb = np.asarray(ImageOps.exif_transpose(image).convert("RGB"))
            return cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as error:
        raise HTTPException(415, "This file could not be decoded as a JPEG, PNG, or WebP image.") from error


def open_video(file: UploadFile, slots: BoundedSemaphore):
    if file.size is None or file.size > VIDEO_LIMIT:
        raise HTTPException(413, "Videos must be 64 MB or smaller.")
    header = file.file.read(64)
    file.file.seek(0)
    if header.startswith(b"\x1a\x45\xdf\xa3") and b"webm" in header:
        suffix = ".webm"
    elif header[4:8] == b"ftyp":
        suffix = ".mp4"
    else:
        raise HTTPException(415, "Choose an MP4, MOV, or WebM video.")

    if not slots.acquire(blocking=False):
        raise HTTPException(429, "Another video is being processed. Try again when it finishes.")
    directory = None
    capture = None
    try:
        directory = TemporaryDirectory(prefix="weld-video-")
        path = Path(directory.name) / f"upload{suffix}"
        with path.open("wb") as destination:
            shutil.copyfileobj(file.file, destination)

        capture = cv2.VideoCapture(str(path))
        if not capture.isOpened():
            raise HTTPException(415, "This video could not be decoded.")
        count = capture.get(cv2.CAP_PROP_FRAME_COUNT)
        total = int(count) if math.isfinite(count) and count > 0 else 0
        fps = capture.get(cv2.CAP_PROP_FPS)
        fps = fps if math.isfinite(fps) and fps > 0 else 30
        width = capture.get(cv2.CAP_PROP_FRAME_WIDTH)
        height = capture.get(cv2.CAP_PROP_FRAME_HEIGHT)
        if width * height > VIDEO_PIXELS:
            raise HTTPException(422, "Video frames must be 1080p or smaller.")
        if total > VIDEO_FRAMES or total / fps > VIDEO_SECONDS + 0.1:
            raise HTTPException(422, "Choose a video up to 60 seconds and 1,800 frames.")
        success, first_frame = capture.read()
        if not success:
            raise HTTPException(415, "This video has no readable frames.")
        return VideoInspection(directory, capture, slots, total, fps, first_frame)
    except BaseException:
        try:
            if capture is not None:
                capture.release()
            if directory is not None:
                directory.cleanup()
        finally:
            slots.release()
        raise


def line(**values) -> bytes:
    return (json.dumps(values, separators=(",", ":")) + "\n").encode()


class VideoInspection:
    def __init__(self, directory, capture, slots, total, fps, first_frame):
        self.directory = directory
        self.capture = capture
        self.slots = slots
        self.total = total
        self.fps = fps
        self.first_frame = first_frame
        self.closed = False

    def close(self):
        if not self.closed:
            self.closed = True
            try:
                self.capture.release()
                self.directory.cleanup()
            finally:
                self.slots.release()

    def frames(self, detector: Detector):
        yield line(type="start", total=self.total or None, fps=self.fps)
        frame = self.first_frame
        origin = self.capture.get(cv2.CAP_PROP_POS_MSEC) / 1000
        previous_time = -1
        processed = 0
        while frame is not None:
            position = self.capture.get(cv2.CAP_PROP_POS_MSEC) / 1000 - origin
            if not math.isfinite(position) or position <= previous_time:
                position = 0 if processed == 0 else previous_time + 1 / self.fps
            if processed >= VIDEO_FRAMES or position >= VIDEO_SECONDS:
                raise HTTPException(422, "Choose a video up to 60 seconds and 1,800 frames.")
            if frame.shape[0] * frame.shape[1] > VIDEO_PIXELS:
                raise HTTPException(422, "Video frames must be 1080p or smaller.")
            prediction = detector.predict(frame)
            processed += 1
            yield line(type="frame", processed=processed, time=round(position, 5), **prediction.model_dump())
            previous_time = position
            ok, frame = self.capture.read()
            if not ok:
                break
        yield line(type="done", processed=processed)

    async def stream(self, detector: Detector) -> AsyncIterator[bytes]:
        frames = iter(self.frames(detector))
        try:
            while (event := await run_in_threadpool(next, frames, None)) is not None:
                yield event
        except HTTPException as error:
            yield line(type="error", message=error.detail)
        except Exception:
            logger.exception("Video inspection failed")
            yield line(type="error", message="This video could not be processed.")


class VideoResponse(StreamingResponse):
    def __init__(self, inspection: VideoInspection, detector: Detector):
        self.inspection = inspection
        self.events = inspection.stream(detector)
        super().__init__(
            self.events,
            media_type="application/x-ndjson",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        try:
            await super().__call__(scope, receive, send)
        finally:
            with CancelScope(shield=True):
                await self.events.aclose()
                await run_in_threadpool(self.inspection.close)
