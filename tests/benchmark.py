import argparse
from pathlib import Path
from statistics import median, quantiles
from time import perf_counter

import httpx

ROOT = Path(__file__).resolve().parents[1]


def summarize(label, samples):
    p95 = quantiles(samples, n=100, method="inclusive")[94]
    print(f"{label}: median {median(samples):.1f} ms, p95 {p95:.1f} ms ({len(samples)} requests)")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--image", type=Path, default=ROOT / "frontend" / "public" / "weld-sample.jpg")
    parser.add_argument("--requests", type=int, default=20)
    options = parser.parse_args()
    if options.requests < 2:
        parser.error("--requests must be at least 2")
    image = options.image.read_bytes()
    timings, model_timings = [], []
    with httpx.Client(base_url=options.url, timeout=60) as client:
        health = client.get("/api/health").json()
        if not health["ready"]:
            raise SystemExit(health["message"])
        print(f"Model device: {health['device']}")
        for index in range(options.requests + 2):
            start = perf_counter()
            response = client.post("/api/image", files={"file": (options.image.name, image, "image/jpeg")})
            elapsed = (perf_counter() - start) * 1000
            response.raise_for_status()
            if index >= 2:
                timings.append(elapsed)
                model_timings.append(response.json()["inference_ms"])
    summarize("YOLO inference", model_timings)
    summarize("Local HTTP round trip", timings)


if __name__ == "__main__":
    main()
