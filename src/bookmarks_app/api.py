"""FastAPI application and REST API endpoints for TabVault."""

from __future__ import annotations

import io
import json
import sqlite3
import zipfile
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from bookmarks_app import __version__
from bookmarks_app.config import Settings
from bookmarks_app.db import BookmarkStore
from bookmarks_app.enrichment import EnrichmentWorker
from bookmarks_app.llm import LLMGateway
from bookmarks_app.schemas import (
    AIStatus,
    BatchCreateRequest,
    BatchCreateResponse,
    BookmarkCreate,
    BookmarkCreateResult,
    BookmarkDetailOut,
    BookmarkListResponse,
    BookmarkOut,
    BookmarkStatus,
    BookmarkUpdate,
    BulkActionRequest,
    BulkActionResponse,
    CategoryCreate,
    CategoryOut,
    CategoryUpdate,
    HealthOut,
    ImportHtmlResponse,
    SortOption,
    StatsOut,
    TabSessionOut,
    TagOut,
)


def create_app(settings: Settings | None = None, *, start_worker: bool = True) -> FastAPI:
    cfg = settings or Settings()
    store = BookmarkStore(cfg.db_path)
    llm = LLMGateway(cfg)
    worker = EnrichmentWorker(store, llm, cfg)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if start_worker:
            worker.recover_pending(include_failed=False)
        yield
        await worker.shutdown()

    app = FastAPI(
        title="TabVault — AI Bookmark & Tab Vault",
        version=__version__,
        lifespan=lifespan,
    )
    app.state.settings = cfg
    app.state.store = store
    app.state.worker = worker

    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=(
            r"^(chrome-extension://.*|https?://(localhost|127\.0\.0\.1|100\.\d+\.\d+\.\d+)(:\d+)?)$"
        ),
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # --- Health & Stats -----------------------------------------------------

    @app.get("/api/health", response_model=HealthOut)
    def health() -> HealthOut:
        stats = store.get_stats(cfg.active_providers(), cfg.llm_mode)
        return HealthOut(
            status="ok",
            version=__version__,
            bookmarks_count=stats.total,
            ai_providers=cfg.active_providers(),
        )

    @app.get("/api/stats", response_model=StatsOut)
    def get_stats() -> StatsOut:
        return store.get_stats(cfg.active_providers(), cfg.llm_mode)

    # --- Bookmarks CRUD & Search --------------------------------------------

    @app.get("/api/bookmarks", response_model=BookmarkListResponse)
    def list_bookmarks(
        q: str = Query(default="", max_length=300),
        status: BookmarkStatus | None = Query(default=None),
        category_id: int | None = Query(default=None),
        tag: str | None = Query(default=None),
        domain: str | None = Query(default=None),
        session_id: int | None = Query(default=None),
        favorite: bool | None = Query(default=None),
        ai_status: AIStatus | None = Query(default=None),
        sort: SortOption = Query(default="newest"),
        limit: int = Query(default=60, ge=1, le=200),
        offset: int = Query(default=0, ge=0),
    ) -> BookmarkListResponse:
        return store.list_bookmarks(
            q=q,
            status=status,
            category_id=category_id,
            tag=tag,
            domain=domain,
            session_id=session_id,
            favorite=favorite,
            ai_status=ai_status,
            sort=sort,
            limit=limit,
            offset=offset,
        )

    @app.post("/api/bookmarks", response_model=BookmarkCreateResult, status_code=201)
    async def create_bookmark(payload: BookmarkCreate) -> BookmarkCreateResult:
        try:
            res = store.create_bookmark(payload)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        if start_worker and payload.auto_enrich and not res.already_existed:
            worker.enqueue(res.bookmark.id)
        return res

    @app.post("/api/bookmarks/batch", response_model=BatchCreateResponse, status_code=201)
    async def create_bookmarks_batch(payload: BatchCreateRequest) -> BatchCreateResponse:
        res = store.create_batch(payload)
        if start_worker and payload.auto_enrich:
            pending_ids = [b.id for b in res.bookmarks if b.ai_status == "pending"]
            worker.enqueue_many(pending_ids)
        return res

    @app.post("/api/bookmarks/bulk", response_model=BulkActionResponse)
    async def bulk_action(payload: BulkActionRequest) -> BulkActionResponse:
        affected = store.bulk_action(payload)
        if start_worker and payload.action == "enrich":
            worker.enqueue_many(payload.ids)
        return BulkActionResponse(affected=affected)

    @app.get("/api/bookmarks/{bookmark_id}", response_model=BookmarkDetailOut)
    def get_bookmark(bookmark_id: int) -> BookmarkDetailOut:
        item = store.get_bookmark(bookmark_id)
        if not item:
            raise HTTPException(status_code=404, detail="Bookmark not found")
        return item

    @app.patch("/api/bookmarks/{bookmark_id}", response_model=BookmarkOut)
    def update_bookmark(bookmark_id: int, payload: BookmarkUpdate) -> BookmarkOut:
        updated = store.update_bookmark(bookmark_id, payload)
        if not updated:
            raise HTTPException(status_code=404, detail="Bookmark not found")
        return updated

    @app.delete("/api/bookmarks/{bookmark_id}", status_code=204)
    def delete_bookmark(bookmark_id: int) -> Response:
        deleted = store.delete_bookmark(bookmark_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Bookmark not found")
        return Response(status_code=204)

    @app.post("/api/bookmarks/{bookmark_id}/visit", response_model=BookmarkOut)
    def visit_bookmark(bookmark_id: int) -> BookmarkOut:
        updated = store.record_visit(bookmark_id)
        if not updated:
            raise HTTPException(status_code=404, detail="Bookmark not found")
        return updated

    @app.post("/api/bookmarks/{bookmark_id}/enrich", response_model=BookmarkOut)
    async def enrich_bookmark(bookmark_id: int) -> BookmarkOut:
        item = store.get_bookmark(bookmark_id)
        if not item:
            raise HTTPException(status_code=404, detail="Bookmark not found")
        store.mark_ai_status(bookmark_id, "pending", "")
        if start_worker:
            worker.enqueue(bookmark_id)
        refreshed = store.get_bookmark(bookmark_id)
        assert refreshed is not None
        return refreshed

    @app.post("/api/enrich/pending")
    async def enrich_all_pending(include_failed: bool = Query(default=True)) -> dict[str, int]:
        ids = store.list_pending_enrichment_ids(include_failed=include_failed)
        for bid in ids:
            store.mark_ai_status(bid, "pending", "")
        queued = worker.enqueue_many(ids) if start_worker else 0
        return {"queued": queued, "total_pending": len(ids)}

    # --- Categories, Tags, Sessions -----------------------------------------

    @app.get("/api/categories", response_model=list[CategoryOut])
    def list_categories() -> list[CategoryOut]:
        return store.list_categories()

    @app.post("/api/categories", response_model=CategoryOut, status_code=201)
    def create_category(payload: CategoryCreate) -> CategoryOut:
        try:
            return store.create_category(payload)
        except sqlite3.IntegrityError as exc:
            raise HTTPException(status_code=409, detail="Category already exists") from exc

    @app.patch("/api/categories/{category_id}", response_model=CategoryOut)
    def update_category(category_id: int, payload: CategoryUpdate) -> CategoryOut:
        try:
            updated = store.update_category(category_id, payload)
        except sqlite3.IntegrityError as exc:
            raise HTTPException(status_code=409, detail="Category name already exists") from exc
        if not updated:
            raise HTTPException(status_code=404, detail="Category not found")
        return updated

    @app.delete("/api/categories/{category_id}", status_code=204)
    def delete_category(category_id: int) -> Response:
        deleted = store.delete_category(category_id)
        if not deleted:
            raise HTTPException(
                status_code=400, detail="Category not found or cannot delete Uncategorized"
            )
        return Response(status_code=204)

    @app.get("/api/tags", response_model=list[TagOut])
    def list_tags(limit: int = Query(default=60, ge=1, le=200)) -> list[TagOut]:
        return store.list_tags(limit=limit)

    @app.get("/api/sessions", response_model=list[TabSessionOut])
    def list_sessions(limit: int = Query(default=50, ge=1, le=200)) -> list[TabSessionOut]:
        return store.list_sessions(limit=limit)

    @app.delete("/api/sessions/{session_id}", status_code=204)
    def delete_session(session_id: int) -> Response:
        deleted = store.delete_session(session_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Session not found")
        return Response(status_code=204)

    # --- Import / Export / Chrome Extension Download ------------------------

    @app.post("/api/import/chrome-html", response_model=ImportHtmlResponse)
    async def import_chrome_html(
        file: UploadFile = File(...),
        auto_enrich: bool = Form(default=True),
        session_name: str | None = Form(default=None),
    ) -> ImportHtmlResponse:
        raw = await file.read()
        if len(raw) > 15_000_000:
            raise HTTPException(status_code=413, detail="Import file exceeds 15 MB limit")
        html_text = raw.decode("utf-8", errors="replace")
        res, new_ids = store.import_chrome_html(
            html_text, auto_enrich=auto_enrich, session_name=session_name
        )
        if start_worker and auto_enrich and new_ids:
            worker.enqueue_many(new_ids)
        return res

    @app.get("/api/export/json")
    def export_json() -> Response:
        data = store.export_all()
        body = json.dumps(data, indent=2, ensure_ascii=False)
        return Response(
            content=body,
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="tabvault-export.json"'},
        )

    @app.get("/api/extension/download")
    def download_extension(request: Request) -> Response:
        ext_dir = cfg.extension_dir
        if not ext_dir.is_dir():
            raise HTTPException(status_code=404, detail="Chrome extension files not found")
        server_origin = str(request.base_url).rstrip("/")
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for file_path in sorted(ext_dir.rglob("*")):
                if file_path.is_dir() or file_path.name.startswith("."):
                    continue
                rel = file_path.relative_to(ext_dir)
                arcname = Path("tabvault-chrome-extension") / rel
                if rel.as_posix() == "config.js":
                    patched = f'export const DEFAULT_SERVER_URL = "{server_origin}";\n'
                    zf.writestr(str(arcname), patched)
                else:
                    zf.write(file_path, str(arcname))
        return Response(
            content=buf.getvalue(),
            media_type="application/zip",
            headers={"Content-Disposition": 'attachment; filename="tabvault-chrome-extension.zip"'},
        )

    # --- Static Frontend SPA ------------------------------------------------

    static_dir = cfg.static_dir
    assets_dir = static_dir / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str) -> Response:
        if full_path.startswith("api/"):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        if static_dir.is_dir():
            candidate = (static_dir / full_path).resolve()
            if full_path and candidate.is_file() and static_dir.resolve() in candidate.parents:
                return FileResponse(candidate)
            index_file = static_dir / "index.html"
            if index_file.is_file():
                return FileResponse(index_file)
        return JSONResponse(
            {
                "app": "TabVault",
                "status": "api-only",
                "docs": "/docs",
                "hint": "Build frontend/ to serve the web UI.",
            }
        )

    return app
