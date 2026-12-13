#Purpose: Count the images and labels in every dataset.

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / "dataset"

for split in ["train", "valid", "test"]:
    images = list((DATASET / split / "images").glob("*"))
    labels = list((DATASET / split / "labels").glob("*.txt"))

    print(split)
    print("Images:", len(images))
    print("Labels:", len(labels))