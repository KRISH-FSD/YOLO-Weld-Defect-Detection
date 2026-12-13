from pathlib import Path
import hashlib

DATASET = Path(__file__).resolve().parents[1] / "dataset"

seen = {}
removed = 0

for split in ["test", "valid", "train"]:

    images = DATASET / split / "images"
    labels = DATASET / split / "labels"

    for image in sorted(images.iterdir()):

        if not image.is_file():
            continue

        image_hash = hashlib.sha256(image.read_bytes()).hexdigest()
        label = labels / f"{image.stem}.txt"

        if image_hash in seen:

            original_image, original_label = seen[image_hash]

            # Check whether both label files exist
            if not label.exists() or not original_label.exists():
                print("Missing label:", image)
                continue

            # Compare bounding box annotations
            current_boxes = sorted(label.read_text().splitlines())
            original_boxes = sorted(original_label.read_text().splitlines())

            if current_boxes != original_boxes:
                print("Label conflict:", image)
                continue

            # Remove duplicate image and its label
            image.unlink()
            label.unlink()

            removed += 1
            print("Removed:", image)

        else:
            seen[image_hash] = (image, label)

print("\nTotal duplicate images removed:", removed)