# WeldScope

**Model required.** The trained weights are excluded from Git. Place your trusted checkpoint at `runs/weld_detection/weights/best.pt` before running the app locally or with Docker.

WeldScope runs the project's trained YOLO weld detector on images, uploaded videos, and browser camera frames. The React application opens with a real image from the bundled test dataset. Its boxes, labels, and confidence scores come from the same FastAPI endpoint used for uploads.

## Run locally

Use Node.js 22.12 or newer. From the project root in PowerShell, reuse the existing Python environment and checkpoint.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-web.txt
npm.cmd --prefix frontend ci
.\.venv\Scripts\python.exe -m uvicorn weld_api.main:app --host 127.0.0.1 --port 8000
```

In a second terminal, run the frontend and open [WeldScope](http://127.0.0.1:5173).

```powershell
npm.cmd --prefix frontend run dev -- --host 127.0.0.1
```

For a fresh CPU-only environment on Windows, create the virtual environment and install the inference dependencies first, then follow the steps above.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install torch==2.11.0 torchvision==0.26.0 --index-url https://download.pytorch.org/whl/cpu
.\.venv\Scripts\python.exe -m pip install ultralytics==8.4.228
```

On macOS or Linux, use `.venv/bin/python` and `npm`. Install the PyTorch build available for your platform.

To serve the built frontend and API from one port locally, run `npm.cmd --prefix frontend run build` before starting Uvicorn, then open [WeldScope on port 8000](http://127.0.0.1:8000). The [API documentation](http://127.0.0.1:8000/docs) is available at that same origin.

## Docker

```sh
docker compose up --build --wait
```

Open [WeldScope on port 8000](http://127.0.0.1:8000). Compose binds to localhost and mounts the existing trained checkpoint read-only. Set `WELD_PORT` to publish on a different local port or `WELD_WEIGHTS_HOST` to mount another trusted three-class checkpoint. The container runs inference on CPU.

## Model and media

- By default, the API uses `runs/weld_detection/weights/best.pt`, the checkpoint selected by the original inference script. Set `WELD_WEIGHTS` to override its path for a local server. `WELD_DEVICE` defaults to `auto`, uses CUDA device 0 when available, and otherwise uses CPU. Set it to `cpu` or a CUDA device index to override that choice.
- A single server process loads the model once. It runs one prediction at a time, allows two predictions to wait, and admits one video stream at a time. The API returns boxes down to 5% confidence so the browser can adjust the filter without running inference again.
- Still JPEG, PNG, and WebP images are limited to 12 MiB and 24 megapixels. MP4, MOV, and WebM videos are limited to 64 MiB, 60 seconds, 1,800 frames, and a 1920×1080 pixel budget per frame. Browser playback depends on the video codec. H.264 MP4 and VP8/VP9 WebM are common compatible choices.
- Webcam access requires localhost or HTTPS and browser permission. The browser sends one sampled JPEG at a time to the inference API. Stop camera or leave the Webcam tab to release the camera. The inspection preview keeps the live camera feed visible while inference updates its overlays.
- The example photo is cropped from `dataset/test/images/bad_weld_vid278_jpeg_jpg.rf.d7b37caf0f75a2942cae27dedf5c4c64.jpg`.

## Tests and latency

Install the test dependencies and run the API suite. It uses the trained checkpoint for image, video, and webcam requests and also checks invalid files, missing weights, upload limits, and inference concurrency.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-web-test.txt
.\.venv\Scripts\python.exe -m pytest -q
```

With FFmpeg on your PATH, generate the local video and simulated webcam fixtures. Playwright starts the API on port 8011 and the frontend on port 5174. It tests desktop and mobile layouts using Chromium. Set `WELD_BROWSER_CHANNEL=msedge` in your shell to use an installed Microsoft Edge instead.

```powershell
.\.venv\Scripts\python.exe tests/prepare_media.py
Set-Location frontend
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

While the app server is running, measure warmed inference and the complete local HTTP round trip on the bundled image. The benchmark skips two warmup requests.

```powershell
.\.venv\Scripts\python.exe tests/benchmark.py --requests 20
```
