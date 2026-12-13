from ultralytics import YOLO
from pathlib import Path

if __name__ == "__main__":

    ROOT = Path(__file__).resolve().parents[1]

    model = YOLO("yolo26m.pt")

    model.train(
        data=str(ROOT / "data.yaml"),
        epochs=100,
        imgsz=640,
        batch=5,
        device=0,
        patience=10,
        workers=2,
        project=str(ROOT / "runs"),
        name="weld_detection"
    )