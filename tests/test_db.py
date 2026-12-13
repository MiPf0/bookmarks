"""Tests for SQLite store, URL normalization, FTS5 search, and Chrome HTML import."""

from __future__ import annotations

from pathlib import Path

import pytest

from bookmarks_app.db import BookmarkStore, build_fts_query, normalize_url
from bookmarks_app.schemas import (
    BatchCreateRequest,
    BatchTabItem,
    BookmarkCreate,
    BookmarkUpdate,
    BulkActionRequest,
    CategoryCreate,
)


def test_normalize_url_strips_tracking_and_normalizes() -> None:
    display, norm, domain = normalize_url(
        "HTTPS://www.Example.COM:443/articles/ai/?utm_source=twitter&id=42&fbclid=abc#section"
    )
    assert domain == "example.com"
    assert norm == "https://www.example.com/articles/ai?id=42"
    assert "utm_source" not in display
    assert "id=42" in display

    _, norm2, domain2 = normalize_url("docs.python.org/3/")
    assert domain2 == "docs.python.org"
    assert norm2 == "https://docs.python.org/3"

    with pytest.raises(ValueError):
        normalize_url("chrome://extensions")


def test_fts_query_sanitizes_special_chars() -> None:
    assert build_fts_query("react hooks c++") == '"react"* AND "hooks"* AND "c"*'
    assert build_fts_query("   ---   ") == ""


def test_crud_dedupe_and_fts_search(tmp_path: Path) -> None:
    store = BookmarkStore(tmp_path / "test.db")
    cats = store.list_categories()
    assert len(cats) >= 10

    first = store.create_bookmark(
        BookmarkCreate(
            url="https://fastapi.tiangolo.com/tutorial/?utm_medium=social",
            title="FastAPI Tutorial",
            notes="Great async Python docs",
            tags=["python", "API Docs"],
            auto_enrich=False,
        )
    )
    assert not first.already_existed
    assert first.bookmark.domain == "fastapi.tiangolo.com"
    assert first.bookmark.tags == ["api-docs", "python"]

    # Duplicate save increments saved_count and preserves existing entry.
    dup = store.create_bookmark(
        BookmarkCreate(
            url="https://fastapi.tiangolo.com/tutorial/",
            title="Duplicate title",
            notes="Second note",
            auto_enrich=False,
        )
    )
    assert dup.already_existed
    assert dup.bookmark.id == first.bookmark.id
    assert dup.bookmark.saved_count == 2
    assert "Second note" in dup.bookmark.notes

    # Apply enrichment with body content and test full-text search on body + tags.
    store.apply_enrichment(
        first.bookmark.id,
        summary="Official step-by-step guide to building async REST APIs with FastAPI.",
        category_name="Dev & Tools",
        tags=["fastapi", "backend"],
        content_text="FastAPI automatically generates OpenAPI schemas using Pydantic models.",
        ai_model="groq:test",
    )

    search_res = store.list_bookmarks(q="Pydantic OpenAPI")
    assert search_res.total == 1
    assert search_res.items[0].id == first.bookmark.id
    assert search_res.items[0].category_name == "Dev & Tools"
    assert search_res.items[0].snippet is not None

    # Update & favorite
    updated = store.update_bookmark(
        first.bookmark.id,
        BookmarkUpdate(is_favorite=True, status="saved"),
    )
    assert updated is not None
    assert updated.is_favorite is True
    assert updated.status == "saved"

    # Visit counter
    visited = store.record_visit(first.bookmark.id)
    assert visited is not None
    assert visited.visit_count == 1


def test_batch_sessions_bulk_actions_and_import(tmp_path: Path) -> None:
    store = BookmarkStore(tmp_path / "batch.db")
    batch = store.create_batch(
        BatchCreateRequest(
            session_name="Morning research tabs",
            tabs=[
                BatchTabItem(url="https://news.ycombinator.com", title="Hacker News"),
                BatchTabItem(url="https://github.com/astral-sh/uv", title="uv Python manager"),
                BatchTabItem(url="chrome://settings", title="Settings"),
            ],
            auto_enrich=False,
        )
    )
    assert batch.created_count == 2
    assert batch.skipped_count == 1
    assert batch.session is not None
    assert batch.session.name == "Morning research tabs"

    sessions = store.list_sessions()
    assert len(sessions) == 1
    assert sessions[0].tab_count == 2

    # Custom category + bulk assign
    custom_cat = store.create_category(
        CategoryCreate(name="Homelab", icon="server", color="#22c55e")
    )
    affected = store.bulk_action(
        BulkActionRequest(
            ids=[b.id for b in batch.bookmarks],
            action="set_category",
            category_id=custom_cat.id,
        )
    )
    assert affected == 2

    # Chrome HTML import
    chrome_html = """
    <!DOCTYPE NETSCAPE-Bookmark-file-1>
    <DL><p>
      <DT><H3>Self Hosting</H3>
      <DL><p>
        <DT><A HREF="https://docker.com/get-started">Docker Docs</A>
        <DT><A HREF="https://github.com/astral-sh/uv">uv duplicate</A>
      </DL><p>
    </DL><p>
    """
    imp, _ = store.import_chrome_html(chrome_html, auto_enrich=False)
    assert imp.created_count == 1
    assert imp.duplicate_count == 1
    docker_res = store.list_bookmarks(tag="self-hosting")
    assert docker_res.total == 2
    assert {item.title for item in docker_res.items} == {"Docker Docs", "uv Python manager"}
