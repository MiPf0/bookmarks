# syntax=docker/dockerfile:1

FROM ghcr.io/astral-sh/uv:0.8.18 AS uv

# --- Stage 1: build React SPA ------------------------------------------------
FROM node:22-slim AS frontend-builder
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

# --- Stage 2: build Python virtualenv ----------------------------------------
FROM python:3.12-slim-bookworm AS python-builder
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /app

COPY pyproject.toml uv.lock README.md ./
RUN uv sync --locked --no-dev --no-install-project

COPY src ./src
RUN uv sync --locked --no-dev --no-editable

# --- Stage 3: minimal non-root runtime image ---------------------------------
FROM python:3.12-slim-bookworm

RUN useradd --create-home --uid 1000 app \
    && mkdir -p /data \
    && chown -R app:app /data

WORKDIR /app
COPY --from=python-builder /app/.venv /app/.venv
COPY --from=frontend-builder /frontend/dist /app/frontend/dist
COPY chrome-extension /app/chrome-extension

ENV PATH=/app/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    DATA_DIR=/data \
    STATIC_DIR=/app/frontend/dist \
    EXTENSION_DIR=/app/chrome-extension

USER app
EXPOSE 8033

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
    CMD ["python", "-m", "bookmarks_app", "healthcheck"]

ENTRYPOINT ["python", "-m", "bookmarks_app"]
CMD ["serve"]
