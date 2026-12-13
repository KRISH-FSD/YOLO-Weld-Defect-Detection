from pathlib import Path
import hashlib

DATASET = Path(__file__).resolve().parents[1] / "dataset"
seen = {}
count = 0
for split in ["test", "valid", "train"]:
    for image in (DATASET / split / "images").iterdir():

        if not image.is_file():
            continue

        image_hash = hashlib.sha256(image.read_bytes()).hexdigest()

        if image_hash in seen:
            count+=1

            print("Original:", Path(seen[image_hash]).resolve().as_uri())
            print("Duplicate:", Path(image).resolve().as_uri())
        else:
            seen[image_hash] = image

print("\nTotal Duplicate Images are :",count)

