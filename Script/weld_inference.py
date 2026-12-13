from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WEIGHTS = ROOT / "runs" / "weld_detection" / "weights" / "best.pt"
CLASSES = ("Bad Weld", "Good Weld", "Defect")
DEFAULT_CONFIDENCE = 0.25


def load_weld_model(weights: Path = DEFAULT_WEIGHTS):
    if not weights.is_file():
        raise FileNotFoundError(weights)

    from ultralytics import YOLO

    model = YOLO(str(weights))
    if model.task != "detect" or set(model.names.values()) != set(CLASSES):
        raise ValueError("Checkpoint must detect Bad Weld, Good Weld, and Defect.")
    return model


def predict_welds(model, image, *, confidence=DEFAULT_CONFIDENCE, device=0):
    return model.predict(image, conf=confidence, device=device, verbose=False)[0]
