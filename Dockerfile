FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.11-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    WELD_DEVICE=cpu WELD_WEIGHTS=/models/best.onnx
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*
COPY requirements-web.txt ./
RUN pip install --no-cache-dir -r requirements-web.txt
COPY Script/weld_inference.py ./Script/weld_inference.py
COPY weld_api/ ./weld_api/
COPY models/best.onnx /models/best.onnx
COPY --from=frontend /build/dist ./frontend/dist
RUN useradd --system --uid 10001 --no-create-home weldscope
USER weldscope
EXPOSE 8000
CMD ["sh", "-c", "exec python -m uvicorn weld_api.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
