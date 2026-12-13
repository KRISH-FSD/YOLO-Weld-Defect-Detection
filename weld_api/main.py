from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from threading import BoundedSemaphore
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse, StreamingResponse
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import Headers
from starlette.types import ASGIApp, Receive, Scope, Send

from Script.weld_inference import ROOT
from weld_api.inference import Detector, ModelStatus, Prediction
from weld_api.media import IMAGE_LIMIT, VIDEO_LIMIT, VideoResponse, decode_image, open_video

router = APIRouter(prefix="/api", tags=["inspection"])
MULTIPART_OVERHEAD = 64 * 1024


class UploadLimit:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        path = scope.get("path", "")
        if scope["type"] != "http" or scope.get("method") != "POST" or path not in {
            "/api/image", "/api/webcam", "/api/video",
        }:
            await self.app(scope, receive, send)
            return

        is_video = path == "/api/video"
        file_limit = VIDEO_LIMIT if is_video else IMAGE_LIMIT
        request_limit = file_limit + MULTIPART_OVERHEAD
        detail = "Videos must be 64 MB or smaller." if is_video else "Images must be 12 MB or smaller."
        length = Headers(scope=scope).get("content-length", "")
        if length.isdecimal() and int(length) > request_limit:
            await JSONResponse({"detail": detail}, status_code=413)(scope, receive, send)
            return

        received = 0

        async def bounded_receive():
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > request_limit:
                raise HTTPException(413, detail)
            return message

        await self.app(scope, bounded_receive, send)


def get_detector(request: Request) -> Detector:
    return request.app.state.detector


DetectorDep = Annotated[Detector, Depends(get_detector)]
Upload = Annotated[UploadFile, File()]


@router.get("/health")
def health(detector: DetectorDep) -> ModelStatus:
    return detector.status()


def predict_upload(file: UploadFile, detector: Detector) -> Prediction:
    detector.require_ready()
    return detector.predict(decode_image(file))


@router.post("/image")
def inspect_image(file: Upload, detector: DetectorDep) -> Prediction:
    return predict_upload(file, detector)


@router.post("/webcam")
def inspect_webcam_frame(file: Upload, detector: DetectorDep) -> Prediction:
    return predict_upload(file, detector)


@router.post("/video", response_class=StreamingResponse)
def inspect_video(file: Upload, detector: DetectorDep, request: Request) -> StreamingResponse:
    detector.require_ready()
    inspection = open_video(file, request.app.state.video_slots)
    return VideoResponse(inspection, detector)


def create_app(detector: Detector | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.detector = detector if detector is not None else Detector()
        app.state.video_slots = BoundedSemaphore(1)
        await run_in_threadpool(app.state.detector.load)
        yield

    app = FastAPI(title="WeldScope API", lifespan=lifespan)
    app.router.redirect_slashes = False
    app.add_middleware(UploadLimit)
    app.include_router(router)

    frontend = ROOT / "frontend" / "dist"
    if (frontend / "index.html").is_file():
        app.frontend("/", directory=frontend)
    return app


app = create_app()
