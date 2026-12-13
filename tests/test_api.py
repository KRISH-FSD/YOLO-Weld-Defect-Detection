from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
from pathlib import Path
from threading import Event
from types import SimpleNamespace

import cv2
from fastapi import HTTPException
from fastapi.testclient import TestClient
import numpy as np
from PIL import Image
import pytest

from weld_api import inference
from weld_api.main import create_app
from weld_api.media import IMAGE_LIMIT

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = ROOT / "frontend" / "public" / "weld-sample.jpg"


@pytest.fixture(scope="module")
def client():
    with TestClient(create_app()) as client:
        assert client.get("/api/health").json()["ready"]
        yield client


def test_image_uses_trained_weights(client):
    with SAMPLE.open("rb") as file:
        response = client.post("/api/image", files={"file": ("sample.jpg", file, "image/jpeg")})
    assert response.status_code == 200
    result = response.json()
    assert result["width"] == 640
    assert result["height"] > 0 and result["inference_ms"] > 0
    assert any(row["confidence"] >= 0.25 for row in result["detections"])
    for row in result["detections"]:
        x1, y1, x2, y2 = row["box"]
        assert row["label"] in {"Good Weld", "Bad Weld", "Defect"}
        assert 0 <= x1 <= x2 <= 1 and 0 <= y1 <= y2 <= 1
        assert 0.05 <= row["confidence"] <= 1


@pytest.mark.parametrize("route", ["image", "webcam", "video"])
def test_invalid_file(client, route):
    response = client.post(f"/api/{route}", files={"file": ("fake.jpg", b"not media", "image/jpeg")})
    assert response.status_code == 415


def test_orientation_matches_the_browser(client):
    encoded = BytesIO()
    image = Image.new("RGB", (90, 45), "gray")
    exif = image.getexif()
    exif[274] = 6
    image.save(encoded, format="JPEG", exif=exif)
    response = client.post("/api/image", files={"file": ("rotate.jpg", encoded.getvalue(), "image/jpeg")})
    assert response.status_code == 200
    assert (response.json()["width"], response.json()["height"]) == (45, 90)


def test_video_stream_reports_real_frame_predictions(client, tmp_path):
    path = tmp_path / "weld.mp4"
    image = cv2.imread(str(SAMPLE))
    height, width = image.shape[:2]
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), 12, (width, height))
    assert writer.isOpened()
    try:
        for _ in range(5):
            writer.write(image)
    finally:
        writer.release()
    for _ in range(2):
        with path.open("rb") as file:
            with client.stream("POST", "/api/video", files={"file": ("weld.mp4", file, "video/mp4")}) as response:
                assert response.status_code == 200
                events = [json.loads(line) for line in response.iter_lines()]
        assert events[0]["type"] == "start"
        assert events[-1] == {"type": "done", "processed": 5}
        frames = events[1:-1]
        assert [frame["processed"] for frame in frames] == [1, 2, 3, 4, 5]
        assert frames[0]["time"] == 0 and frames[-1]["time"] > frames[1]["time"]
        assert all(frame["detections"] and frame["inference_ms"] > 0 for frame in frames)


def test_webcam_endpoint_accepts_real_jpeg(client):
    with SAMPLE.open("rb") as file:
        response = client.post("/api/webcam", files={"file": ("camera.jpg", file, "image/jpeg")})
    assert response.status_code == 200
    assert response.json()["detections"]


def test_upload_size_is_bounded(client):
    client_file = BytesIO(b"0" * (IMAGE_LIMIT + 1))
    assert client.post("/api/image", files={"file": ("big.jpg", client_file, "image/jpeg")}).status_code == 413


def test_chunked_upload_size_is_bounded(client):
    boundary = "weld-boundary"

    def chunks():
        yield (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="big.jpg"\r\n'
               'Content-Type: image/jpeg\r\n\r\n').encode()
        for _ in range(13):
            yield b"0" * (1024 * 1024)
        yield f"\r\n--{boundary}--\r\n".encode()
    response = client.post("/api/image", content=chunks(), headers={
        "Content-Type": f"multipart/form-data; boundary={boundary}",
    })
    assert response.status_code == 413


def test_missing_weights_returns_service_unavailable(monkeypatch, tmp_path):
    monkeypatch.setenv("WELD_WEIGHTS", str(tmp_path / "missing.pt"))
    with TestClient(create_app()) as client:
        response = client.get("/api/health")
        assert response.json()["ready"] is False
        assert "missing" in response.json()["message"]
        with SAMPLE.open("rb") as file:
            response = client.post("/api/image", files={"file": ("sample.jpg", file, "image/jpeg")})
        assert response.status_code == 503


def test_concurrent_predictors_are_serialized_and_queue_is_bounded(monkeypatch):
    detector = inference.Detector()
    detector.model = object()
    frame = np.zeros((40, 60, 3), dtype=np.uint8)
    computing = Event()
    finish = Event()

    class Boxes:
        cls = conf = np.empty(0)

        def cpu(self):
            return self

        @property
        def xyxyn(self):
            return SimpleNamespace(clamp=lambda *_: np.empty((0, 4)))

    def predict(*args, **kwargs):
        computing.set()
        assert finish.wait(5)
        return SimpleNamespace(boxes=Boxes(), names={})

    monkeypatch.setattr(inference, "predict_welds", predict)
    with ThreadPoolExecutor(max_workers=2) as pool:
        future = pool.submit(detector.predict, frame)
        try:
            assert computing.wait(5)
            assert not detector.model_lock.acquire(blocking=False)
            assert detector.slots.acquire(blocking=False)
            assert detector.slots.acquire(blocking=False)
            try:
                with pytest.raises(HTTPException) as error:
                    detector.predict(frame)
                assert error.value.status_code == 429
            finally:
                detector.slots.release()
                detector.slots.release()
        finally:
            finish.set()
        assert future.result().detections == []
