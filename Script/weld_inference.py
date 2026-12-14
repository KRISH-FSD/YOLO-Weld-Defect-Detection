import ast
import os
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WEIGHTS = ROOT / "models" / "best.onnx"
CLASSES = ("Bad Weld", "Good Weld", "Defect")
DEFAULT_CONFIDENCE = 0.25
NMS_IOU_THRESHOLD = 0.7
MAX_DETECTIONS = 300
_CLASS_BOX_OFFSET = 7680.0
_TONE_COLORS = {
    "Good Weld": (82, 140, 25),
    "Bad Weld": (30, 100, 186),
    "Defect": (56, 62, 214),
}


class _NormalizedBoxes(np.ndarray):
    """NumPy array with a `.clamp(min, max)` helper matching PyTorch tensors."""

    def clamp(self, min_val: float = 0.0, max_val: float = 1.0) -> np.ndarray:
        return np.clip(self, min_val, max_val)


class WeldBoxes:
    """Detection container matching the Ultralytics Boxes attributes used by the API."""

    def __init__(self, cls: np.ndarray, conf: np.ndarray, xyxyn: np.ndarray):
        self.cls = cls
        self.conf = conf
        self.xyxyn = xyxyn.view(_NormalizedBoxes)

    def cpu(self) -> "WeldBoxes":
        return self


class WeldResult:
    """Prediction result matching the Ultralytics Results interface."""

    def __init__(self, image: np.ndarray, boxes: WeldBoxes, names: dict[int, str]):
        self._image = image
        self.boxes = boxes
        self.names = names

    def plot(self) -> np.ndarray:
        canvas = self._image.copy()
        height, width = canvas.shape[:2]
        for class_id, score, box in zip(self.boxes.cls, self.boxes.conf, self.boxes.xyxyn):
            label = self.names[int(class_id)]
            color = _TONE_COLORS.get(label, (255, 180, 0))
            x1, y1, x2, y2 = (
                int(round(box[0] * width)),
                int(round(box[1] * height)),
                int(round(box[2] * width)),
                int(round(box[3] * height)),
            )
            cv2.rectangle(canvas, (x1, y1), (x2, y2), color, 2)
            cv2.putText(
                canvas,
                f"{label} {score:.2f}",
                (x1, max(16, y1 - 6)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.55,
                color,
                2,
                cv2.LINE_AA,
            )
        return canvas


class OnnxWeldModel:
    """Lightweight ONNX Runtime wrapper for 3-class YOLO weld detection."""

    backend = "onnx"
    task = "detect"

    def __init__(self, weights: Path):
        import onnxruntime as ort

        options = ort.SessionOptions()
        threads = min(2, os.cpu_count() or 1)
        options.intra_op_num_threads = threads
        options.inter_op_num_threads = 1
        options.enable_mem_pattern = True
        options.enable_cpu_mem_arena = True

        self.session = ort.InferenceSession(
            str(weights),
            sess_options=options,
            providers=["CPUExecutionProvider"],
        )
        meta = self.session.get_modelmeta().custom_metadata_map
        if meta.get("task", "detect") != "detect":
            raise ValueError("Checkpoint must detect Bad Weld, Good Weld, and Defect.")

        raw_names = meta.get("names")
        if raw_names:
            parsed = ast.literal_eval(raw_names)
            self.names = {int(k): str(v) for k, v in parsed.items()}
        else:
            self.names = dict(enumerate(CLASSES))

        if set(self.names.values()) != set(CLASSES):
            raise ValueError("Checkpoint must detect Bad Weld, Good Weld, and Defect.")

        input_meta = self.session.get_inputs()[0]
        self.input_name = input_meta.name
        shape = input_meta.shape
        self.input_height = int(shape[2]) if len(shape) >= 4 and isinstance(shape[2], int) else 640
        self.input_width = int(shape[3]) if len(shape) >= 4 and isinstance(shape[3], int) else 640

    def _empty_result(self, image: np.ndarray) -> WeldResult:
        empty = WeldBoxes(
            np.empty(0, dtype=np.float32),
            np.empty(0, dtype=np.float32),
            np.empty((0, 4), dtype=np.float32),
        )
        return WeldResult(image, empty, self.names)

    def predict(self, image: np.ndarray, confidence: float = DEFAULT_CONFIDENCE) -> WeldResult:
        height, width = image.shape[:2]
        if height <= 0 or width <= 0:
            return self._empty_result(image)

        ratio = min(self.input_width / width, self.input_height / height)
        new_w, new_h = round(width * ratio), round(height * ratio)
        dw, dh = (self.input_width - new_w) / 2.0, (self.input_height - new_h) / 2.0
        pad_top, pad_bottom = round(dh - 0.1), round(dh + 0.1)
        pad_left, pad_right = round(dw - 0.1), round(dw + 0.1)

        resized = cv2.resize(image, (new_w, new_h), interpolation=cv2.INTER_LINEAR)
        padded = cv2.copyMakeBorder(
            resized,
            pad_top,
            pad_bottom,
            pad_left,
            pad_right,
            cv2.BORDER_CONSTANT,
            value=(114, 114, 114),
        )
        tensor = padded[:, :, ::-1].transpose(2, 0, 1).astype(np.float32) * (1.0 / 255.0)
        output = self.session.run(None, {self.input_name: tensor[None]})[0]

        preds = output[0].T
        scores = preds[:, 4:]
        cls_ids = scores.argmax(axis=1)
        confs = scores[np.arange(len(preds)), cls_ids]
        keep = confs >= confidence
        if not np.any(keep):
            return self._empty_result(image)

        preds = preds[keep]
        cls_ids = cls_ids[keep]
        confs = confs[keep]

        cx, cy, bw, bh = preds[:, 0], preds[:, 1], preds[:, 2], preds[:, 3]
        x1 = cx - bw * 0.5
        y1 = cy - bh * 0.5
        offsets = cls_ids.astype(np.float32) * _CLASS_BOX_OFFSET
        nms_boxes = np.stack([x1 + offsets, y1 + offsets, bw, bh], axis=1).tolist()
        indices = cv2.dnn.NMSBoxes(nms_boxes, confs.tolist(), confidence, NMS_IOU_THRESHOLD)
        kept = np.asarray(indices, dtype=np.int64).reshape(-1)[:MAX_DETECTIONS]
        if kept.size == 0:
            return self._empty_result(image)

        x1_k, y1_k, bw_k, bh_k = x1[kept], y1[kept], bw[kept], bh[kept]
        xyxyn = np.stack(
            [
                (x1_k - pad_left) / new_w,
                (y1_k - pad_top) / new_h,
                (x1_k + bw_k - pad_left) / new_w,
                (y1_k + bh_k - pad_top) / new_h,
            ],
            axis=1,
        ).astype(np.float32)
        np.clip(xyxyn, 0.0, 1.0, out=xyxyn)

        boxes = WeldBoxes(cls_ids[kept].astype(np.float32), confs[kept].astype(np.float32), xyxyn)
        return WeldResult(image, boxes, self.names)


def load_weld_model(weights: Path = DEFAULT_WEIGHTS):
    if not weights.is_file():
        raise FileNotFoundError(weights)

    if weights.suffix.lower() == ".onnx":
        return OnnxWeldModel(weights)

    from ultralytics import YOLO

    model = YOLO(str(weights))
    if model.task != "detect" or set(model.names.values()) != set(CLASSES):
        raise ValueError("Checkpoint must detect Bad Weld, Good Weld, and Defect.")
    return model


def predict_welds(model, image, *, confidence=DEFAULT_CONFIDENCE, device=0):
    if getattr(model, "backend", None) == "onnx":
        return model.predict(image, confidence=confidence)
    return model.predict(image, conf=confidence, device=device, verbose=False)[0]
