import logging
import os
from pathlib import Path
from threading import BoundedSemaphore, Lock
from time import perf_counter

from fastapi import HTTPException
from pydantic import BaseModel

from Script.weld_inference import DEFAULT_WEIGHTS, ROOT, load_weld_model, predict_welds

logger = logging.getLogger(__name__)
MIN_CONFIDENCE = 0.05


class Detection(BaseModel):
    id: int
    label: str
    confidence: float
    box: tuple[float, float, float, float]


class Prediction(BaseModel):
    width: int
    height: int
    inference_ms: float
    detections: list[Detection]


class ModelStatus(BaseModel):
    ready: bool
    device: str | None = None
    message: str | None = None


class Detector:
    def __init__(self):
        self.model = None
        self.device = None
        self.error = "The weld model is starting."
        self.slots = BoundedSemaphore(3)
        self.model_lock = Lock()

    def load(self):
        weights = Path(os.environ.get("WELD_WEIGHTS", str(DEFAULT_WEIGHTS)))
        os.environ.setdefault("YOLO_CONFIG_DIR", str(ROOT / ".weld-runtime"))
        os.environ.setdefault("YOLO_AUTOINSTALL", "false")
        try:
            self.model = load_weld_model(weights)
            device = os.environ.get("WELD_DEVICE", "auto")
            if getattr(self.model, "backend", None) == "onnx":
                self.device = "cpu" if device in ("auto", "cpu") else device
            else:
                import torch

                if device == "auto":
                    device = "0" if torch.cuda.is_available() else "cpu"
                if device == "cpu":
                    torch.set_num_threads(min(4, os.cpu_count() or 1))
                elif device.isdecimal() and int(device) >= torch.cuda.device_count():
                    raise RuntimeError(f"CUDA device {device} is unavailable")
                self.device = device
            self.error = None
        except FileNotFoundError:
            logger.error("Weld weights are missing at %s", weights)
            self.model = None
            self.error = "Weld model weights are missing. Set WELD_WEIGHTS to your trained checkpoint and restart the server."
        except Exception:
            logger.exception("Could not load weld weights at %s", weights)
            self.model = None
            self.error = "The weld model could not start. Check the server log for the checkpoint or device error."

    def status(self) -> ModelStatus:
        return ModelStatus(ready=self.model is not None, device=self.device, message=self.error)

    def require_ready(self):
        if self.model is None:
            raise HTTPException(503, self.error)

    def predict(self, image) -> Prediction:
        self.require_ready()
        if not self.slots.acquire(blocking=False):
            raise HTTPException(429, "The weld model is busy. Try again in a moment.")
        try:
            with self.model_lock:
                started = perf_counter()
                result = predict_welds(self.model, image, confidence=MIN_CONFIDENCE, device=self.device)
                boxes = result.boxes.cpu()
                detections = [
                    Detection(id=index, label=result.names[int(class_id)], confidence=round(score, 5), box=box)
                    for index, (class_id, score, box) in enumerate(
                        zip(boxes.cls.tolist(), boxes.conf.tolist(), boxes.xyxyn.clamp(0, 1).tolist())
                    )
                ]
                elapsed = (perf_counter() - started) * 1000
        except Exception:
            logger.exception("Weld prediction failed")
            raise HTTPException(500, "The weld model could not process this frame.") from None
        finally:
            self.slots.release()
        height, width = image.shape[:2]
        return Prediction(width=width, height=height, inference_ms=round(elapsed, 2), detections=detections)
