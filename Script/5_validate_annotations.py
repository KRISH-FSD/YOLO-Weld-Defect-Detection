from pathlib import Path
from collections import Counter

DATASET = Path(__file__).resolve().parents[1] / "dataset"

NUM_CLASSES = 3  # Change this to your actual number of classes

total_errors = 0

for split in ["train", "valid", "test"]:

    labels = DATASET / split / "labels"
    class_counts = Counter()
    errors = 0

    print(f"\n===== {split.upper()} =====")

    for label in labels.glob("*.txt"):

        seen = set()

        for line in label.read_text().splitlines():

            if not line.strip():
                continue

            values = line.split()

            # 1. Check label format
            if len(values) != 5:
                print("Invalid format:", label.name)
                errors += 1
                continue

            try:
                cls = int(values[0])
                x, y, w, h = map(float, values[1:])

            except ValueError:
                print("Invalid values:", label.name)
                errors += 1
                continue

            # 2. Check class ID
            if not 0 <= cls < NUM_CLASSES:
                print("Invalid class ID:", label.name)
                errors += 1
                continue

            # 3. Check normalized coordinates
            if not all(0 <= v <= 1 for v in [x, y, w, h]):
                print("Invalid coordinates:", label.name)
                errors += 1
                continue

            # 4. Check bounding box size
            if w <= 0 or h <= 0:
                print("Invalid box size:", label.name)
                errors += 1
                continue

            # 5. Check image boundaries
            if not (0 <= x-w/2 <= x+w/2 <= 1 and
                    0 <= y-h/2 <= y+h/2 <= 1):

                print("Box outside image:", label.name)
                errors += 1
                continue

            # 6. Check duplicate bounding boxes
            box = (cls, x, y, w, h)

            if box in seen:
                print("Duplicate bounding box:", label.name)
                errors += 1
                continue

            seen.add(box)

            # 7. Count valid bounding boxes per class
            class_counts[cls] += 1

    print("\nClass Distribution:")

    for cls in range(NUM_CLASSES):
        print(f"Class {cls}: {class_counts[cls]}")

    print("Total valid bounding boxes:", sum(class_counts.values()))
    print("Annotation errors:", errors)

    total_errors += errors

print("\nTotal annotation errors:", total_errors)