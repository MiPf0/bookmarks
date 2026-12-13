"""End-to-end REST API tests for TabVault."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from bookmarks_app.api import create_app
from bookmarks_app.config import Settings


def _make_client(tmp_path: Path) -> TestClient:
    repo_root = Path(__file__).resolve().parent.parent
    cfg = Settings(
        data_dir=tmp_path / "data",
        static_dir=tmp_path / "static",
        extension_dir=repo_root / "chrome-extension",
        groq_api_key="",
        gemini_api_key="",
        nvidia_api_key="",
        openrouter_api_key="",
    )
    app = create_app(cfg, start_worker=False)
    return TestClient(app)


def test_api_bookmark_lifecycle_and_stats(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    created = client.post(
        "/api/bookmarks",
        json={
            "url": "https://example.org/ai-guide",
            "title": "AI Engineering Guide",
            "tags": ["ai", "reading"],
            "auto_enrich": False,
        },
    )
    assert created.status_code == 201
    data = created.json()
    assert data["already_existed"] is False
    bid = data["bookmark"]["id"]

    listing = client.get("/api/bookmarks", params={"q": "Engineering"})
    assert listing.status_code == 200
    assert listing.json()["total"] == 1

    patched = client.patch(
        f"/api/bookmarks/{bid}",
        json={"is_favorite": True, "notes": "Read on weekend"},
    )
    assert patched.status_code == 200
    assert patched.json()["is_favorite"] is True

    visited = client.post(f"/api/bookmarks/{bid}/visit")
    assert visited.status_code == 200
    assert visited.json()["visit_count"] == 1

    stats = client.get("/api/stats")
    assert stats.status_code == 200
    assert stats.json()["total"] == 1
    assert stats.json()["favorites"] == 1

    export = client.get("/api/export/json")
    assert export.status_code == 200
    assert len(export.json()["bookmarks"]) == 1

    deleted = client.delete(f"/api/bookmarks/{bid}")
    assert deleted.status_code == 204
    assert client.get(f"/api/bookmarks/{bid}").status_code == 404


def test_api_batch_tabs_and_chrome_import(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    batch = client.post(
        "/api/bookmarks/batch",
        json={
            "session_name": "Afternoon tabs",
            "tabs": [
                {"url": "https://react.dev", "title": "React Docs"},
                {"url": "https://tailwindcss.com", "title": "Tailwind CSS"},
            ],
            "auto_enrich": False,
        },
    )
    assert batch.status_code == 201
    body = batch.json()
    assert body["created_count"] == 2
    assert body["session"]["name"] == "Afternoon tabs"

    sessions = client.get("/api/sessions")
    assert sessions.status_code == 200
    assert len(sessions.json()) == 1

    html = b'<DL><DT><A HREF="https://sqlite.org">SQLite Home</A></DL>'
    imp = client.post(
        "/api/import/chrome-html",
        files={"file": ("bookmarks.html", html, "text/html")},
        data={"auto_enrich": "false"},
    )
    assert imp.status_code == 200
    assert imp.json()["created_count"] == 1

    ext_zip = client.get("/api/extension/download")
    assert ext_zip.status_code == 200
    assert ext_zip.headers["content-type"] == "application/zip"
    assert len(ext_zip.content) > 500
