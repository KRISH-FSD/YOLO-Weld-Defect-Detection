<div align="center">
  <a href="https://yolo-weld-defect-detection.onrender.com">
    <img src="docs/hero-banner.svg" alt="WeldScope animated hero banner showing real-time YOLO weld inspection" width="100%" />
  </a>

  <br /><br />

  <p>
    <a href="https://yolo-weld-defect-detection.onrender.com">
      <img src="https://img.shields.io/badge/LIVE_DEMO-Open_WeldScope-ff6a00?style=for-the-badge&logo=render&logoColor=white" alt="Live Demo" />
    </a>
    <a href="#-quick-start-run-locally">
      <img src="https://img.shields.io/badge/Quick_Start-Run_Locally-b91c1c?style=for-the-badge&logo=rocket&logoColor=white" alt="Quick Start" />
    </a>
    <a href="#-api-reference--media-limits">
      <img src="https://img.shields.io/badge/API-FastAPI_Docs-ea580c?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI Docs" />
    </a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Model-YOLO26n_ONNX_(9.4_MB)-1c1210?style=flat-square" alt="YOLO26n ONNX" />
    <img src="https://img.shields.io/badge/Runtime-ONNX_Runtime_(~132_MB_RAM)-ea580c?style=flat-square" alt="ONNX Runtime" />
    <img src="https://img.shields.io/badge/Frontend-React_19_+_GSAP_+_Tailwind_v4-dc2626?style=flat-square" alt="React 19" />
    <img src="https://img.shields.io/badge/Backend-FastAPI_+_OpenCV-991b1b?style=flat-square" alt="FastAPI" />
    <img src="https://img.shields.io/badge/Deploy-Render_Free_Tier_Ready-22c55e?style=flat-square" alt="Render Free Tier Ready" />
  </p>

  <p>
    <strong>AI-powered weld quality &amp; defect detection across still images, streamed videos, and live webcams.</strong><br />
    Detects <code>Good Weld</code>, <code>Bad Weld</code>, and <code>Defect</code> in real time with a lightweight ONNX engine built to run smoothly on a 512&nbsp;MB free-tier container.
  </p>
</div>

---

## Table of Contents

- [Highlights](#-highlights)
- [How It Works](#-how-it-works)
- [Quick Start (Run Locally)](#-quick-start-run-locally)
- [Deploy Free (Render / Docker)](#-deploy-free-render--docker)
- [Model, Dataset & Training Metrics](#-model-dataset--training-metrics)
- [API Reference & Media Limits](#-api-reference--media-limits)
- [Tests & Latency Benchmark](#-tests--latency-benchmark)
- [Project Structure](#-project-structure)

---

## ✨ Highlights

| Feature | What WeldScope Does |
| :--- | :--- |
| **3 Inspection Modes** | Switch seamlessly inside the preview header between **Image**, **Video** (NDJSON frame streaming), and **Webcam** (`getUserMedia` rear/front camera). |
| **Lightweight ONNX Engine** | Runs [`models/best.onnx`](models/best.onnx) (`9.4 MB`) via `onnxruntime` (~`132 MB` RSS) — zero PyTorch required in production, fitting 512&nbsp;MB free-tier servers. |
| **Instant Threshold Filtering** | Backend returns detections down to `5%` confidence so adjusting the UI confidence slider (`5%–100%`) updates boxes instantly without re-running inference. |
| **Interactive Inspection UI** | Bidirectional bounding-box & list highlighting, Original/Annotated toggle, global drag-and-drop, smooth interactive hero wave lines, and GSAP blur transitions. |
| **Single-Origin Architecture** | FastAPI serves both `/api/*` and the compiled Vite/React SPA (`frontend/dist`) on one origin — no CORS configuration needed. |

---

## 🔄 How It Works

<div align="center">
  <img src="docs/pipeline-flow.svg" alt="WeldScope animated end-to-end inference pipeline" width="100%" />
</div>

<details>
<summary><strong>Interactive System Flow Diagram (Click to expand)</strong></summary>

```mermaid
flowchart LR
    U["Browser UI (React 19 + Vite)"] -->|"GET /api/health"| H["ModelStatus"]
    U -->|"POST /api/image (<=12 MB)"| G["UploadLimit Middleware"]
    U -->|"POST /api/webcam (JPEG frame)"| G
    U -->|"POST /api/video (<=64 MB)"| G
    G -->|"Image Decode + EXIF Transpose"| D["Detector (BoundedSemaphore 3 + Lock)"]
    G -->|"OpenCV VideoCapture (BoundedSemaphore 1)"| V["VideoInspection (NDJSON Stream)"]
    V -->|"Per-frame BGR array"| D
    D -->|"640x640 Letterbox + Class-Aware NMS"| O["ONNX Runtime (models/best.onnx)"]
    O -->|"Boxes >= 0.05 conf"| U
```

</details>

---

## 🚀 Quick Start (Run Locally)

### Prerequisites
* **Python 3.10+**
* **Node.js 22.12+** (for building or developing the React frontend)
* *(Optional)* **FFmpeg** on `PATH` (only needed to generate E2E video/webcam fixtures)

### Step 1: Clone & Install Dependencies

<details open>
<summary><strong>Windows (PowerShell)</strong></summary>

```powershell
git clone https://github.com/KRISH-FSD/YOLO-Weld-Defect-Detection.git
cd YOLO-Weld-Defect-Detection

python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-web.txt
npm.cmd --prefix frontend ci
```

</details>

<details>
<summary><strong>macOS / Linux (bash/zsh)</strong></summary>

```bash
git clone https://github.com/KRISH-FSD/YOLO-Weld-Defect-Detection.git
cd YOLO-Weld-Defect-Detection

python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-web.txt
npm --prefix frontend ci
```

</details>

### Step 2: Run the App

Choose either **Single-Port Production Mode** (fastest way to try it) or **Two-Terminal Dev Mode** (for editing React with hot reload):

<details open>
<summary><strong>Option A: Single-Port Mode (API + Built Frontend on :8000)</strong></summary>

```powershell
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m uvicorn weld_api.main:app --host 127.0.0.1 --port 8000
```

Open **[http://127.0.0.1:8000](http://127.0.0.1:8000)** (and interactive API docs at **[http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)**).

</details>

<details>
<summary><strong>Option B: Development Mode (Hot Reload on :5173 + API on :8000)</strong></summary>

Terminal 1 — FastAPI backend:
```powershell
.\.venv\Scripts\python.exe -m uvicorn weld_api.main:app --host 127.0.0.1 --port 8000
```

Terminal 2 — Vite frontend dev server (proxies `/api` -> `127.0.0.1:8000`):
```powershell
npm.cmd --prefix frontend run dev -- --host 127.0.0.1
```

Open **[http://127.0.0.1:5173](http://127.0.0.1:5173)**.

</details>

*(Optional)* To run inference against a PyTorch `.pt` checkpoint locally instead of `models/best.onnx`, install `ultralytics==8.4.228` and set `WELD_WEIGHTS=runs/weld_detection/weights/best.pt`.

---

## ☁️ Deploy Free (Render / Docker)

WeldScope includes a multi-stage [`Dockerfile`](Dockerfile) and [`render.yaml`](render.yaml) tuned for **free-tier 512 MB RAM** hosting:

### Option 1: Render Free Tier (`$0 / month`)
1. Fork or push this repo to GitHub (`models/best.onnx` and `render.yaml` are already tracked).
2. In [Render Dashboard](https://dashboard.render.com), click **New +** -> **Blueprint** (or **Web Service** -> **Docker**).
3. Select your repository, choose the **Free** compute plan (`0.1 CPU`, `512 MB RAM`), and click **Deploy web service**.
4. Render builds the React bundle, installs `requirements-web.txt` (`onnxruntime` + `opencv-python-headless`), serves over **HTTPS** (required for mobile/desktop Webcams), and verifies `/api/health`.

### Option 2: Local Docker Compose
```sh
docker compose up --build --wait
```
Open **[http://127.0.0.1:8000](http://127.0.0.1:8000)**. Set `WELD_PORT` to change the host port or `WELD_WEIGHTS_HOST` to mount another 3-class ONNX checkpoint.

---

## 🧠 Model, Dataset & Training Metrics

* **Classes (`nc: 3`):** `Bad Weld`, `Good Weld`, `Defect`
* **Dataset Split:** `1,609` train pairs · `281` validation pairs · `126` test pairs
* **Production Weights:** [`models/best.onnx`](models/best.onnx) (`9.4 MB`, exported from 50-epoch `yolo26n` run)

| Metric (Epoch 50 Validation) | Value |
| :--- | :---: |
| **mAP@50** | `66.9%` (`0.669`) |
| **mAP@50–95** | `40.3%` (`0.403`) |
| **Precision** | `67.7%` (`0.677`) |
| **Recall** | `62.7%` (`0.627`) |

<details>
<summary><strong>Data Validation, Training & Evaluation Scripts (<code>Script/</code>)</strong></summary>

| Script | Purpose |
| :--- | :--- |
| [`Script/1_data_analyse.py`](Script/1_data_analyse.py) | Count image and label files across `train`, `valid`, and `test`. |
| [`Script/2_validate_labels.py`](Script/2_validate_labels.py) | Detect missing/extra labels and corrupted images. |
| [`Script/3_duplicates.py`](Script/3_duplicates.py) / [`4_clean_duplicates.py`](Script/4_clean_duplicates.py) | Find and remove exact SHA-256 duplicate image/label pairs. |
| [`Script/5_validate_annotations.py`](Script/5_validate_annotations.py) | Verify YOLO box bounds, class IDs, and duplicate boxes. |
| [`Script/7_train.py`](Script/7_train.py) | Train YOLO weld detection model on GPU/CPU. |
| [`Script/8_evaluate.py`](Script/8_evaluate.py) | Evaluate checkpoint metrics & plots on `test` split. |
| [`Script/9_predict.py`](Script/9_predict.py) | Standalone OpenCV desktop viewer using [`Script/weld_inference.py`](Script/weld_inference.py). |

</details>

---

## 🔌 API Reference & Media Limits

| Method & Path | Input | Output | Concurrency |
| :--- | :--- | :--- | :--- |
| `GET /api/health` | — | `{ ready, device, message }` | Unlimited |
| `POST /api/image` | `multipart/form-data` (`file`) | `{ width, height, inference_ms, detections[] }` | 1 active + 2 queued (`429` if full) |
| `POST /api/webcam` | `multipart/form-data` (`file`) | `{ width, height, inference_ms, detections[] }` | Shares predictor queue (`429` skipped by UI) |
| `POST /api/video` | `multipart/form-data` (`file`) | `application/x-ndjson` (`start`, `frame`, `done`, `error`) | 1 stream at a time (`429` if busy) |

<details>
<summary><strong>Media Limits & Runtime Environment Variables</strong></summary>

* **Images:** Still `JPEG`, `PNG`, or `WebP` up to **12 MB** and **24 MP** (EXIF orientation auto-applied).
* **Videos:** `MP4`, `MOV`, or `WebM` up to **64 MB**, **60 seconds**, **1,800 frames**, and **1920×1080** pixels per frame.
* **Environment Variables:**
  * `WELD_WEIGHTS` — Path to `.onnx` (default: `models/best.onnx`) or `.pt` checkpoint.
  * `WELD_DEVICE` — `auto` (default), `cpu`, or CUDA index (`0`, etc. for `.pt`).
  * `PORT` — HTTP port used by the Docker command (default: `8000`).

</details>

---

## 🧪 Tests & Latency Benchmark

<details>
<summary><strong>Run API Tests, Playwright E2E Suite & Benchmarks</strong></summary>

1. **FastAPI Test Suite (`pytest`)**:
   ```powershell
   .\.venv\Scripts\python.exe -m pip install -r requirements-web-test.txt
   .\.venv\Scripts\python.exe -m pytest -q
   ```

2. **Playwright E2E Tests (Desktop + Mobile)**:
   *(Requires FFmpeg on `PATH` to build test media fixtures; set `$env:WELD_BROWSER_CHANNEL="msedge"` to use Microsoft Edge.)*
   ```powershell
   .\.venv\Scripts\python.exe tests/prepare_media.py
   Set-Location frontend
   npx.cmd playwright install chromium
   npm.cmd run test:e2e
   ```

3. **HTTP Round-Trip Latency Benchmark** (while server is running on `:8000`):
   ```powershell
   .\.venv\Scripts\python.exe tests/benchmark.py --requests 20
   ```

</details>

---

## 📁 Project Structure

```text
├── docs/                  # Animated README hero & pipeline SVGs
├── frontend/              # React 19 + TypeScript + Tailwind v4 + GSAP UI
│   ├── public/            # Sample weld image (weld-sample.jpg)
│   ├── src/               # App, Hero, SmoothLinesField, InspectionPreview, Workbench, hooks
│   └── tests/             # Playwright desktop & mobile E2E tests
├── models/                # Tracked ONNX checkpoint (best.onnx, 9.4 MB)
├── Script/                # Data prep, validation, training, evaluation & inference wrapper
├── tests/                 # FastAPI pytest suite, media fixture generator & benchmark
├── weld_api/              # FastAPI app, ASGI UploadLimit middleware, ONNX detector & streaming
├── Dockerfile             # Multi-stage Node + Python 3.11 ONNX Runtime image
├── compose.yaml           # Local Docker Compose setup
└── render.yaml            # Render free-tier Docker Blueprint
```
