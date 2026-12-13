from ultralytics import YOLO
from pathlib import Path

if __name__ == "__main__":

    ROOT = Path(__file__).resolve().parents[1]

    model = YOLO(str(ROOT / "runs/weld_detection/weights/best.pt"))

    metrics = model.val(
        data=str(ROOT / "data.yaml"),
        split="test",
        device=0,
        imgsz=640,
        batch=4,
        plots=True
    )

    print("Precision:", metrics.box.mp)
    print("Recall:", metrics.box.mr)
    print("mAP50:", metrics.box.map50)
    print("mAP50-95:", metrics.box.map)