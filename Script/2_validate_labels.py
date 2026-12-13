# Purpose: Find missing labels, extra labels and corrupted images.

from pathlib import Path
from PIL import Image

DATASET = Path(__file__).resolve().parents[1] / "dataset"

for split in ["train", "valid", "test"]:
    images = DATASET / split / "images"
    labels = DATASET / split / "labels"

    for image in images.iterdir():
        if not image.is_file():
            continue

        if not (labels / f"{image.stem}.txt").exists():
            print("Missing label:", image)

        try:
            with Image.open(image) as img:
                img.verify()
        except Exception:
            print("Corrupted image:", image)

    image_names = {p.stem for p in images.iterdir()}

    for label in labels.glob("*.txt"):
        if label.stem not in image_names:
            print("Extra label:", label)

print("Dataset verification completed.")