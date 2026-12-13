"""SQLite persistence layer with FTS5 full-text search (Synology CIFS-safe)."""

from __future__ import annotations

import contextlib
import re
import sqlite3
import threading
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from bs4 import BeautifulSoup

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
    CategoryCreate,
    CategoryOut,
    CategoryUpdate,
    ImportHtmlResponse,
    SortOption,
    StatsOut,
    TabSessionOut,
    TagOut,
)

TRACKING_PARAMS = frozenset(
    {
        "fbclid",
        "gclid",
        "dclid",
        "gbraid",
        "wbraid",
        "igshid",
        "mc_cid",
        "mc_eid",
        "mkt_tok",
        "si",
    }
)

DEFAULT_CATEGORIES: tuple[tuple[str, str, str, str, str], ...] = (
    ("AI & Tech", "ai-tech", "cpu", "#6366f1", "AI models, agents, hardware, and tech news"),
    (
        "Dev & Tools",
        "dev-tools",
        "code-2",
        "#0ea5e9",
        "Programming, GitHub repos, libraries, DevOps",
    ),
    (
        "Reading & Articles",
        "reading-articles",
        "book-open",
        "#f59e0b",
        "Long-form essays, blogs, newsletters, research",
    ),
    (
        "Design & Media",
        "design-media",
        "sparkles",
        "#ec4899",
        "UI/UX inspiration, video, audio, photography",
    ),
    ("Work & Career", "work-career", "briefcase", "#64748b", "Job tools, management, productivity"),
    (
        "Finance & Investing",
        "finance-investing",
        "trending-up",
        "#10b981",
        "Markets, ETFs, banking, taxes, economics",
    ),
    (
        "Food & Health",
        "food-health",
        "utensils",
        "#84cc16",
        "Recipes, nutrition, fitness, wellness",
    ),
    (
        "Shopping & Gear",
        "shopping-gear",
        "shopping-bag",
        "#f97316",
        "Products, reviews, wishlists, gadgets",
    ),
    ("Travel & Life", "travel-life", "compass", "#14b8a6", "Trips, places, events, everyday life"),
    (
        "Reference & Docs",
        "reference-docs",
        "library",
        "#8b5cf6",
        "Documentation, manuals, wikis, cheat sheets",
    ),
    ("Uncategorized", "uncategorized", "inbox", "#71717a", "Waiting to be categorized"),
)

SLUG_RE = re.compile(r"[^a-z0-9]+")
FTS_TOKEN_RE = re.compile(r"[\w]+", re.UNICODE)


def utc_now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def slugify(value: str) -> str:
    slug = SLUG_RE.sub("-", value.strip().lower()).strip("-")
    return slug or "item"


def clean_tag(tag: str) -> str:
    cleaned = SLUG_RE.sub("-", tag.strip().lower()).strip("-")
    return cleaned[:40]


def normalize_url(raw_url: str) -> tuple[str, str, str]:
    """Normalize a user-provided URL.

    Returns (display_url, normalized_url, domain).
    Raises ValueError for empty or non-HTTP(S) URLs.
    """
    raw = raw_url.strip()
    if not raw:
        raise ValueError("URL cannot be empty")
    if "://" not in raw:
        raw = f"https://{raw}"

    parts = urlsplit(raw)
    scheme = parts.scheme.lower()
    if scheme not in ("http", "https"):
        raise ValueError(f"Unsupported URL scheme: {scheme}")
    if not parts.hostname:
        raise ValueError("URL must contain a valid hostname")

    hostname = parts.hostname.lower()
    port = parts.port
    if (scheme == "http" and port == 80) or (scheme == "https" and port == 443):
        port = None

    netloc = f"{hostname}:{port}" if port else hostname
    if parts.username:
        auth = f"{parts.username}:{parts.password}" if parts.password else parts.username
        netloc = f"{auth}@{netloc}"

    path = parts.path or ""
    if path == "/":
        path = ""
    elif path.endswith("/") and len(path) > 1:
        path = path.rstrip("/")

    # Strip known marketing/tracking query parameters while preserving meaningful ones.
    filtered_query = [
        (k, v)
        for k, v in parse_qsl(parts.query, keep_blank_values=True)
        if not k.lower().startswith("utm_") and k.lower() not in TRACKING_PARAMS
    ]
    query_str = urlencode(filtered_query, doseq=True)

    # Preserve hash-router fragments (e.g. #/settings) but drop plain anchor jumps.
    fragment = parts.fragment if parts.fragment.startswith("/") else ""

    normalized = urlunsplit((scheme, netloc, path, query_str, fragment))
    display_url = urlunsplit((scheme, netloc, parts.path or "/", query_str, parts.fragment))
    domain = hostname[4:] if hostname.startswith("www.") else hostname
    return display_url, normalized, domain


def build_fts_query(raw_query: str) -> str:
    """Turn arbitrary user input into a safe SQLite FTS5 prefix query."""
    tokens = [t for t in FTS_TOKEN_RE.findall(raw_query.lower()) if t]
    if not tokens:
        return ""
    return " AND ".join(f'"{tok}"*' for tok in tokens[:12])


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    slug TEXT NOT NULL UNIQUE,
    icon TEXT NOT NULL DEFAULT 'folder',
    color TEXT NOT NULL DEFAULT '#6366f1',
    description TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 100,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tab_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'chrome-extension',
    tab_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bookmarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    url TEXT NOT NULL,
    normalized_url TEXT NOT NULL UNIQUE,
    domain TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'inbox',
    is_favorite INTEGER NOT NULL DEFAULT 0,
    favicon_url TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    content_text TEXT NOT NULL DEFAULT '',
    reading_time_min INTEGER,
    language TEXT NOT NULL DEFAULT '',
    ai_status TEXT NOT NULL DEFAULT 'pending',
    ai_error TEXT NOT NULL DEFAULT '',
    ai_model TEXT NOT NULL DEFAULT '',
    session_id INTEGER REFERENCES tab_sessions(id) ON DELETE SET NULL,
    saved_count INTEGER NOT NULL DEFAULT 1,
    visit_count INTEGER NOT NULL DEFAULT 0,
    last_visited_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_status ON bookmarks(status);
CREATE INDEX IF NOT EXISTS idx_bookmarks_category ON bookmarks(category_id);
CREATE INDEX IF NOT EXISTS idx_bookmarks_session ON bookmarks(session_id);
CREATE INDEX IF NOT EXISTS idx_bookmarks_created ON bookmarks(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookmarks_ai_status ON bookmarks(ai_status);
CREATE INDEX IF NOT EXISTS idx_bookmarks_domain ON bookmarks(domain);

CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS bookmark_tags (
    bookmark_id INTEGER NOT NULL REFERENCES bookmarks(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (bookmark_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_bookmark_tags_tag ON bookmark_tags(tag_id);

CREATE VIRTUAL TABLE IF NOT EXISTS bookmarks_fts USING fts5(
    bookmark_id UNINDEXED,
    title,
    summary,
    notes,
    domain,
    url,
    category_name,
    tags_text,
    content_text,
    tokenize='unicode61 remove_diacritics 2'
);
"""


class BookmarkStore:
    """Thread-safe SQLite repository with FTS5 indexing."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._write_lock = threading.Lock()
        self.init_db()

    @contextlib.contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(
            str(self.db_path),
            timeout=15.0,
            isolation_level=None,
            check_same_thread=False,
        )
        conn.row_factory = sqlite3.Row
        # CIFS/SMB safe mode: DELETE avoids WAL -shm mmap locking issues on Synology NAS.
        conn.execute("PRAGMA journal_mode=DELETE;")
        conn.execute("PRAGMA foreign_keys=ON;")
        conn.execute("PRAGMA busy_timeout=10000;")
        try:
            yield conn
        finally:
            conn.close()

    def init_db(self) -> None:
        with self._write_lock, self._connect() as conn:
            conn.executescript(SCHEMA_SQL)
            now = utc_now_iso()
            for idx, (name, slug, icon, color, desc) in enumerate(DEFAULT_CATEGORIES):
                conn.execute(
                    """
                    INSERT OR IGNORE INTO categories
                        (name, slug, icon, color, description, sort_order, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (name, slug, icon, color, desc, idx * 10, now),
                )

    def _uncategorized_id(self, conn: sqlite3.Connection) -> int | None:
        row = conn.execute("SELECT id FROM categories WHERE slug = 'uncategorized'").fetchone()
        return int(row["id"]) if row else None

    def _sync_fts(self, conn: sqlite3.Connection, bookmark_id: int) -> None:
        conn.execute("DELETE FROM bookmarks_fts WHERE bookmark_id = ?", (bookmark_id,))
        row = conn.execute(
            """
            SELECT b.id, b.title, b.summary, b.notes, b.domain, b.url, b.content_text,
                   COALESCE(c.name, 'Uncategorized') AS category_name
            FROM bookmarks b
            LEFT JOIN categories c ON c.id = b.category_id
            WHERE b.id = ?
            """,
            (bookmark_id,),
        ).fetchone()
        if not row:
            return
        tag_rows = conn.execute(
            """
            SELECT t.name FROM tags t
            JOIN bookmark_tags bt ON bt.tag_id = t.id
            WHERE bt.bookmark_id = ?
            ORDER BY t.name
            """,
            (bookmark_id,),
        ).fetchall()
        tags_text = " ".join(r["name"] for r in tag_rows)
        conn.execute(
            """
            INSERT INTO bookmarks_fts
                (bookmark_id, title, summary, notes, domain, url, category_name,
                 tags_text, content_text)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                row["id"],
                row["title"],
                row["summary"],
                row["notes"],
                row["domain"],
                row["url"],
                row["category_name"],
                tags_text,
                row["content_text"],
            ),
        )

    def _set_tags(self, conn: sqlite3.Connection, bookmark_id: int, raw_tags: list[str]) -> None:
        conn.execute("DELETE FROM bookmark_tags WHERE bookmark_id = ?", (bookmark_id,))
        seen: set[str] = set()
        for raw in raw_tags:
            tag = clean_tag(raw)
            if not tag or tag in seen:
                continue
            seen.add(tag)
            conn.execute("INSERT OR IGNORE INTO tags (name) VALUES (?)", (tag,))
            tag_row = conn.execute("SELECT id FROM tags WHERE name = ?", (tag,)).fetchone()
            if tag_row:
                conn.execute(
                    "INSERT OR IGNORE INTO bookmark_tags (bookmark_id, tag_id) VALUES (?, ?)",
                    (bookmark_id, int(tag_row["id"])),
                )

    def _add_tags(self, conn: sqlite3.Connection, bookmark_id: int, raw_tags: list[str]) -> None:
        for raw in raw_tags:
            tag = clean_tag(raw)
            if not tag:
                continue
            conn.execute("INSERT OR IGNORE INTO tags (name) VALUES (?)", (tag,))
            tag_row = conn.execute("SELECT id FROM tags WHERE name = ?", (tag,)).fetchone()
            if tag_row:
                conn.execute(
                    "INSERT OR IGNORE INTO bookmark_tags (bookmark_id, tag_id) VALUES (?, ?)",
                    (bookmark_id, int(tag_row["id"])),
                )

    def _hydrate_bookmarks(
        self,
        conn: sqlite3.Connection,
        rows: list[sqlite3.Row],
        snippets: dict[int, str] | None = None,
    ) -> list[BookmarkOut]:
        if not rows:
            return []
        ids = [int(r["id"]) for r in rows]
        placeholders = ",".join("?" for _ in ids)
        tag_map: dict[int, list[str]] = {bid: [] for bid in ids}
        tag_rows = conn.execute(
            f"""
            SELECT bt.bookmark_id, t.name
            FROM bookmark_tags bt
            JOIN tags t ON t.id = bt.tag_id
            WHERE bt.bookmark_id IN ({placeholders})
            ORDER BY t.name
            """,
            ids,
        ).fetchall()
        for tr in tag_rows:
            tag_map[int(tr["bookmark_id"])].append(str(tr["name"]))

        results: list[BookmarkOut] = []
        for r in rows:
            bid = int(r["id"])
            results.append(
                BookmarkOut(
                    id=bid,
                    url=str(r["url"]),
                    normalized_url=str(r["normalized_url"]),
                    domain=str(r["domain"]),
                    title=str(r["title"]),
                    summary=str(r["summary"]),
                    notes=str(r["notes"]),
                    category_id=int(r["category_id"]) if r["category_id"] is not None else None,
                    category_name=str(r["category_name"] or "Uncategorized"),
                    category_color=str(r["category_color"] or "#71717a"),
                    category_icon=str(r["category_icon"] or "inbox"),
                    status=r["status"],
                    is_favorite=bool(r["is_favorite"]),
                    favicon_url=str(r["favicon_url"] or ""),
                    image_url=str(r["image_url"] or ""),
                    reading_time_min=(
                        int(r["reading_time_min"]) if r["reading_time_min"] is not None else None
                    ),
                    language=str(r["language"] or ""),
                    ai_status=r["ai_status"],
                    ai_error=str(r["ai_error"] or ""),
                    ai_model=str(r["ai_model"] or ""),
                    session_id=int(r["session_id"]) if r["session_id"] is not None else None,
                    session_name=str(r["session_name"]) if r["session_name"] is not None else None,
                    saved_count=int(r["saved_count"]),
                    visit_count=int(r["visit_count"]),
                    last_visited_at=(
                        str(r["last_visited_at"]) if r["last_visited_at"] is not None else None
                    ),
                    created_at=str(r["created_at"]),
                    updated_at=str(r["updated_at"]),
                    tags=tag_map.get(bid, []),
                    snippet=snippets.get(bid) if snippets else None,
                    has_content=bool(r["has_content"]),
                )
            )
        return results

    def _select_bookmark_row(
        self, conn: sqlite3.Connection, bookmark_id: int
    ) -> sqlite3.Row | None:
        row: sqlite3.Row | None = conn.execute(
            """
            SELECT b.*,
                   COALESCE(c.name, 'Uncategorized') AS category_name,
                   COALESCE(c.color, '#71717a') AS category_color,
                   COALESCE(c.icon, 'inbox') AS category_icon,
                   s.name AS session_name,
                   (length(b.content_text) > 0) AS has_content
            FROM bookmarks b
            LEFT JOIN categories c ON c.id = b.category_id
            LEFT JOIN tab_sessions s ON s.id = b.session_id
            WHERE b.id = ?
            """,
            (bookmark_id,),
        ).fetchone()
        return row

    def get_bookmark(self, bookmark_id: int) -> BookmarkDetailOut | None:
        with self._connect() as conn:
            row = self._select_bookmark_row(conn, bookmark_id)
            if not row:
                return None
            base = self._hydrate_bookmarks(conn, [row])[0]
            return BookmarkDetailOut(**base.model_dump(), content_text=str(row["content_text"]))

    def create_bookmark(
        self,
        payload: BookmarkCreate,
        *,
        session_id: int | None = None,
    ) -> BookmarkCreateResult:
        display_url, normalized, domain = normalize_url(payload.url)
        now = utc_now_iso()
        initial_title = (payload.title or "").strip() or domain

        with self._write_lock, self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                existing = conn.execute(
                    "SELECT id, status, notes, category_id FROM bookmarks WHERE normalized_url = ?",
                    (normalized,),
                ).fetchone()
                if existing:
                    bid = int(existing["id"])
                    new_notes = existing["notes"]
                    if payload.notes.strip() and payload.notes.strip() not in new_notes:
                        new_notes = (
                            f"{new_notes}\n{payload.notes.strip()}"
                            if new_notes
                            else payload.notes.strip()
                        )
                    new_status = "inbox" if existing["status"] == "archived" else existing["status"]
                    new_cat = payload.category_id or existing["category_id"]
                    conn.execute(
                        """
                        UPDATE bookmarks
                        SET saved_count = saved_count + 1,
                            updated_at = ?,
                            notes = ?,
                            status = ?,
                            category_id = COALESCE(?, category_id),
                            session_id = COALESCE(?, session_id)
                        WHERE id = ?
                        """,
                        (now, new_notes, new_status, new_cat, session_id, bid),
                    )
                    if payload.tags:
                        self._add_tags(conn, bid, payload.tags)
                    self._sync_fts(conn, bid)
                    row = self._select_bookmark_row(conn, bid)
                    conn.execute("COMMIT")
                    assert row is not None
                    return BookmarkCreateResult(
                        bookmark=self._hydrate_bookmarks(conn, [row])[0],
                        already_existed=True,
                    )

                category_id = payload.category_id or self._uncategorized_id(conn)
                ai_status: AIStatus = "pending" if payload.auto_enrich else "done"
                cur = conn.execute(
                    """
                    INSERT INTO bookmarks
                        (url, normalized_url, domain, title, summary, notes, category_id,
                         status, favicon_url, ai_status, session_id, created_at, updated_at)
                    VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        display_url,
                        normalized,
                        domain,
                        initial_title,
                        payload.notes.strip(),
                        category_id,
                        payload.status,
                        (payload.favicon_url or "").strip(),
                        ai_status,
                        session_id,
                        now,
                        now,
                    ),
                )
                bid = int(cur.lastrowid or 0)
                if payload.tags:
                    self._set_tags(conn, bid, payload.tags)
                self._sync_fts(conn, bid)
                row = self._select_bookmark_row(conn, bid)
                conn.execute("COMMIT")
                assert row is not None
                return BookmarkCreateResult(
                    bookmark=self._hydrate_bookmarks(conn, [row])[0],
                    already_existed=False,
                )
            except Exception:
                conn.execute("ROLLBACK")
                raise

    def create_batch(self, payload: BatchCreateRequest) -> BatchCreateResponse:
        now = utc_now_iso()
        valid_items: list[tuple[str, str | None, str | None]] = []
        skipped = 0
        for item in payload.tabs:
            try:
                normalize_url(item.url)
                valid_items.append((item.url, item.title, item.favicon_url))
            except ValueError:
                skipped += 1

        session_out: TabSessionOut | None = None
        session_id: int | None = None

        if valid_items and (len(valid_items) > 1 or payload.session_name):
            default_label = datetime.now(UTC).strftime("%b %d, %H:%M UTC")
            session_name = (payload.session_name or "").strip() or (
                f"Tab stash · {default_label} ({len(valid_items)} tabs)"
            )
            with self._write_lock, self._connect() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO tab_sessions (name, source, tab_count, created_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    (session_name, payload.source, len(valid_items), now),
                )
                session_id = int(cur.lastrowid or 0)
                session_out = TabSessionOut(
                    id=session_id,
                    name=session_name,
                    source=payload.source,
                    tab_count=len(valid_items),
                    created_at=now,
                    bookmarks_preview=[],
                )

        created_count = 0
        duplicate_count = 0
        saved_bookmarks: list[BookmarkOut] = []

        for url, title, favicon in valid_items:
            res = self.create_bookmark(
                BookmarkCreate(
                    url=url,
                    title=title,
                    notes=payload.notes,
                    category_id=payload.category_id,
                    status=payload.status,
                    favicon_url=favicon,
                    auto_enrich=payload.auto_enrich,
                ),
                session_id=session_id,
            )
            saved_bookmarks.append(res.bookmark)
            if res.already_existed:
                duplicate_count += 1
            else:
                created_count += 1

        if session_out:
            session_out.bookmarks_preview = [b.title for b in saved_bookmarks[:4]]

        return BatchCreateResponse(
            session=session_out,
            created_count=created_count,
            duplicate_count=duplicate_count,
            skipped_count=skipped,
            bookmarks=saved_bookmarks,
        )

    def list_bookmarks(
        self,
        *,
        q: str = "",
        status: BookmarkStatus | None = None,
        category_id: int | None = None,
        tag: str | None = None,
        domain: str | None = None,
        session_id: int | None = None,
        favorite: bool | None = None,
        ai_status: AIStatus | None = None,
        sort: SortOption = "newest",
        limit: int = 60,
        offset: int = 0,
    ) -> BookmarkListResponse:
        where_clauses: list[str] = []
        params: list[Any] = []
        joins: list[str] = []
        snippets: dict[int, str] = {}
        fts_query = build_fts_query(q) if q.strip() else ""
        use_fts = bool(fts_query)

        if use_fts:
            joins.append("JOIN bookmarks_fts fts ON fts.bookmark_id = b.id")
            where_clauses.append("bookmarks_fts MATCH ?")
            params.append(fts_query)
        elif q.strip():
            like = f"%{q.strip()}%"
            where_clauses.append(
                "(b.title LIKE ? OR b.summary LIKE ? OR b.url LIKE ? OR b.domain LIKE ?)"
            )
            params.extend([like, like, like, like])

        if status:
            where_clauses.append("b.status = ?")
            params.append(status)
        if category_id is not None:
            where_clauses.append("b.category_id = ?")
            params.append(category_id)
        if domain:
            where_clauses.append("b.domain = ?")
            params.append(domain.lower())
        if session_id is not None:
            where_clauses.append("b.session_id = ?")
            params.append(session_id)
        if favorite is True:
            where_clauses.append("b.is_favorite = 1")
        if ai_status:
            where_clauses.append("b.ai_status = ?")
            params.append(ai_status)
        if tag:
            cleaned = clean_tag(tag)
            joins.append("JOIN bookmark_tags bt_filter ON bt_filter.bookmark_id = b.id")
            joins.append("JOIN tags t_filter ON t_filter.id = bt_filter.tag_id")
            where_clauses.append("t_filter.name = ?")
            params.append(cleaned)

        join_sql = "\n".join(joins)
        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

        order_map: dict[SortOption, str] = {
            "newest": "b.created_at DESC, b.id DESC",
            "oldest": "b.created_at ASC, b.id ASC",
            "most_visited": "b.visit_count DESC, b.created_at DESC",
            "title": "b.title COLLATE NOCASE ASC",
            "relevance": (
                "bm25(bookmarks_fts, 0.0, 10.0, 6.0, 4.0, 5.0, 2.0, 4.0, 6.0, 1.0) ASC, "
                "b.created_at DESC"
                if use_fts
                else "b.created_at DESC, b.id DESC"
            ),
        }
        effective_sort: SortOption = "relevance" if (use_fts and sort == "newest") else sort
        order_sql = order_map[effective_sort]

        snippet_select = (
            ", snippet(bookmarks_fts, -1, '[[', ']]', '…', 22) AS search_snippet" if use_fts else ""
        )

        with self._connect() as conn:
            total_row = conn.execute(
                f"SELECT COUNT(DISTINCT b.id) AS cnt FROM bookmarks b {join_sql} {where_sql}",
                params,
            ).fetchone()
            total = int(total_row["cnt"]) if total_row else 0

            rows = conn.execute(
                f"""
                SELECT DISTINCT b.*,
                       COALESCE(c.name, 'Uncategorized') AS category_name,
                       COALESCE(c.color, '#71717a') AS category_color,
                       COALESCE(c.icon, 'inbox') AS category_icon,
                       s.name AS session_name,
                       (length(b.content_text) > 0) AS has_content
                       {snippet_select}
                FROM bookmarks b
                LEFT JOIN categories c ON c.id = b.category_id
                LEFT JOIN tab_sessions s ON s.id = b.session_id
                {join_sql}
                {where_sql}
                ORDER BY {order_sql}
                LIMIT ? OFFSET ?
                """,
                [*params, limit, offset],
            ).fetchall()

            if use_fts:
                for r in rows:
                    val = r["search_snippet"]
                    if val:
                        snippets[int(r["id"])] = str(val)

            items = self._hydrate_bookmarks(conn, rows, snippets=snippets if use_fts else None)

        return BookmarkListResponse(items=items, total=total, limit=limit, offset=offset)

    def update_bookmark(self, bookmark_id: int, payload: BookmarkUpdate) -> BookmarkOut | None:
        now = utc_now_iso()
        with self._write_lock, self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                existing = conn.execute(
                    "SELECT id FROM bookmarks WHERE id = ?", (bookmark_id,)
                ).fetchone()
                if not existing:
                    conn.execute("ROLLBACK")
                    return None

                updates: list[str] = ["updated_at = ?"]
                params: list[Any] = [now]

                if payload.title is not None:
                    updates.append("title = ?")
                    params.append(payload.title.strip())
                if payload.summary is not None:
                    updates.append("summary = ?")
                    params.append(payload.summary.strip())
                if payload.notes is not None:
                    updates.append("notes = ?")
                    params.append(payload.notes)
                if payload.category_id is not None:
                    updates.append("category_id = ?")
                    params.append(payload.category_id)
                if payload.status is not None:
                    updates.append("status = ?")
                    params.append(payload.status)
                if payload.is_favorite is not None:
                    updates.append("is_favorite = ?")
                    params.append(1 if payload.is_favorite else 0)

                params.append(bookmark_id)
                conn.execute(
                    f"UPDATE bookmarks SET {', '.join(updates)} WHERE id = ?",
                    params,
                )
                if payload.tags is not None:
                    self._set_tags(conn, bookmark_id, payload.tags)
                self._sync_fts(conn, bookmark_id)
                row = self._select_bookmark_row(conn, bookmark_id)
                conn.execute("COMMIT")
                assert row is not None
                return self._hydrate_bookmarks(conn, [row])[0]
            except Exception:
                conn.execute("ROLLBACK")
                raise

    def record_visit(self, bookmark_id: int) -> BookmarkOut | None:
        now = utc_now_iso()
        with self._write_lock, self._connect() as conn:
            conn.execute(
                """
                UPDATE bookmarks
                SET visit_count = visit_count + 1, last_visited_at = ?
                WHERE id = ?
                """,
                (now, bookmark_id),
            )
            row = self._select_bookmark_row(conn, bookmark_id)
            return self._hydrate_bookmarks(conn, [row])[0] if row else None

    def delete_bookmark(self, bookmark_id: int) -> bool:
        with self._write_lock, self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                cur = conn.execute("DELETE FROM bookmarks WHERE id = ?", (bookmark_id,))
                conn.execute("DELETE FROM bookmarks_fts WHERE bookmark_id = ?", (bookmark_id,))
                conn.execute("COMMIT")
                return cur.rowcount > 0
            except Exception:
                conn.execute("ROLLBACK")
                raise

    def bulk_action(self, req: BulkActionRequest) -> int:
        now = utc_now_iso()
        placeholders = ",".join("?" for _ in req.ids)
        with self._write_lock, self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                affected = 0
                if req.action == "delete":
                    cur = conn.execute(
                        f"DELETE FROM bookmarks WHERE id IN ({placeholders})", req.ids
                    )
                    conn.execute(
                        f"DELETE FROM bookmarks_fts WHERE bookmark_id IN ({placeholders})", req.ids
                    )
                    affected = cur.rowcount
                elif req.action == "set_status" and req.status:
                    cur = conn.execute(
                        f"UPDATE bookmarks SET status = ?, updated_at = ? "
                        f"WHERE id IN ({placeholders})",
                        [req.status, now, *req.ids],
                    )
                    affected = cur.rowcount
                elif req.action == "set_category" and req.category_id is not None:
                    cur = conn.execute(
                        f"UPDATE bookmarks SET category_id = ?, updated_at = ? "
                        f"WHERE id IN ({placeholders})",
                        [req.category_id, now, *req.ids],
                    )
                    affected = cur.rowcount
                    for bid in req.ids:
                        self._sync_fts(conn, bid)
                elif req.action == "favorite":
                    cur = conn.execute(
                        f"UPDATE bookmarks SET is_favorite = 1, updated_at = ? "
                        f"WHERE id IN ({placeholders})",
                        [now, *req.ids],
                    )
                    affected = cur.rowcount
                elif req.action == "unfavorite":
                    cur = conn.execute(
                        f"UPDATE bookmarks SET is_favorite = 0, updated_at = ? "
                        f"WHERE id IN ({placeholders})",
                        [now, *req.ids],
                    )
                    affected = cur.rowcount
                elif req.action == "add_tag" and req.tag:
                    for bid in req.ids:
                        self._add_tags(conn, bid, [req.tag])
                        self._sync_fts(conn, bid)
                    affected = len(req.ids)
                elif req.action == "enrich":
                    cur = conn.execute(
                        f"UPDATE bookmarks SET ai_status = 'pending', ai_error = '', "
                        f"updated_at = ? WHERE id IN ({placeholders})",
                        [now, *req.ids],
                    )
                    affected = cur.rowcount
                conn.execute("COMMIT")
                return affected
            except Exception:
                conn.execute("ROLLBACK")
                raise

    # --- Enrichment helpers -------------------------------------------------

    def mark_ai_status(self, bookmark_id: int, status: AIStatus, error: str = "") -> None:
        with self._write_lock, self._connect() as conn:
            conn.execute(
                """
                UPDATE bookmarks
                SET ai_status = ?, ai_error = ?, updated_at = ?
                WHERE id = ?
                """,
                (status, error[:500], utc_now_iso(), bookmark_id),
            )

    def apply_enrichment(
        self,
        bookmark_id: int,
        *,
        title: str | None = None,
        summary: str | None = None,
        category_name: str | None = None,
        tags: list[str] | None = None,
        favicon_url: str | None = None,
        image_url: str | None = None,
        content_text: str | None = None,
        reading_time_min: int | None = None,
        language: str | None = None,
        ai_model: str = "",
    ) -> None:
        now = utc_now_iso()
        with self._write_lock, self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                existing = conn.execute(
                    """
                    SELECT b.id, b.category_id, c.slug AS category_slug, b.favicon_url, b.image_url
                    FROM bookmarks b
                    LEFT JOIN categories c ON c.id = b.category_id
                    WHERE b.id = ?
                    """,
                    (bookmark_id,),
                ).fetchone()
                if not existing:
                    conn.execute("ROLLBACK")
                    return

                # Only overwrite category if currently Uncategorized or None.
                new_category_id = existing["category_id"]
                if category_name and (
                    existing["category_id"] is None or existing["category_slug"] == "uncategorized"
                ):
                    cat_row = conn.execute(
                        "SELECT id FROM categories WHERE name = ? COLLATE NOCASE",
                        (category_name.strip(),),
                    ).fetchone()
                    if cat_row:
                        new_category_id = int(cat_row["id"])

                updates: list[str] = [
                    "ai_status = 'done'",
                    "ai_error = ''",
                    "ai_model = ?",
                    "category_id = ?",
                    "updated_at = ?",
                ]
                params: list[Any] = [ai_model, new_category_id, now]

                if title and title.strip():
                    updates.append("title = ?")
                    params.append(title.strip()[:500])
                if summary is not None and summary.strip():
                    updates.append("summary = ?")
                    params.append(summary.strip()[:2000])
                if favicon_url and not existing["favicon_url"]:
                    updates.append("favicon_url = ?")
                    params.append(favicon_url.strip()[:2048])
                if image_url:
                    updates.append("image_url = ?")
                    params.append(image_url.strip()[:2048])
                if content_text is not None:
                    updates.append("content_text = ?")
                    params.append(content_text[:20000])
                if reading_time_min is not None:
                    updates.append("reading_time_min = ?")
                    params.append(reading_time_min)
                if language:
                    updates.append("language = ?")
                    params.append(language[:16])

                params.append(bookmark_id)
                conn.execute(
                    f"UPDATE bookmarks SET {', '.join(updates)} WHERE id = ?",
                    params,
                )
                if tags:
                    self._add_tags(conn, bookmark_id, tags)
                self._sync_fts(conn, bookmark_id)
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise

    def list_pending_enrichment_ids(self, include_failed: bool = False) -> list[int]:
        statuses = (
            ("pending", "processing", "failed") if include_failed else ("pending", "processing")
        )
        placeholders = ",".join("?" for _ in statuses)
        with self._connect() as conn:
            rows = conn.execute(
                f"SELECT id FROM bookmarks WHERE ai_status IN ({placeholders}) ORDER BY id ASC",
                statuses,
            ).fetchall()
            return [int(r["id"]) for r in rows]

    # --- Categories, Tags, Sessions, Stats ----------------------------------

    def list_categories(self) -> list[CategoryOut]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT c.*, COUNT(b.id) AS bookmark_count
                FROM categories c
                LEFT JOIN bookmarks b ON b.category_id = c.id
                GROUP BY c.id
                ORDER BY c.sort_order ASC, c.name COLLATE NOCASE ASC
                """
            ).fetchall()
            return [
                CategoryOut(
                    id=int(r["id"]),
                    name=str(r["name"]),
                    slug=str(r["slug"]),
                    icon=str(r["icon"]),
                    color=str(r["color"]),
                    description=str(r["description"]),
                    sort_order=int(r["sort_order"]),
                    bookmark_count=int(r["bookmark_count"]),
                )
                for r in rows
            ]

    def create_category(self, payload: CategoryCreate) -> CategoryOut:
        name = payload.name.strip()
        slug = slugify(name)
        now = utc_now_iso()
        with self._write_lock, self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO categories
                    (name, slug, icon, color, description, sort_order, created_at)
                VALUES (?, ?, ?, ?, ?, 95, ?)
                """,
                (
                    name,
                    slug,
                    payload.icon.strip(),
                    payload.color.strip(),
                    payload.description.strip(),
                    now,
                ),
            )
            cid = int(cur.lastrowid or 0)
            return CategoryOut(
                id=cid,
                name=name,
                slug=slug,
                icon=payload.icon.strip(),
                color=payload.color.strip(),
                description=payload.description.strip(),
                sort_order=95,
                bookmark_count=0,
            )

    def update_category(self, category_id: int, payload: CategoryUpdate) -> CategoryOut | None:
        with self._write_lock, self._connect() as conn:
            existing = conn.execute(
                "SELECT * FROM categories WHERE id = ?", (category_id,)
            ).fetchone()
            if not existing:
                return None
            name = payload.name.strip() if payload.name else str(existing["name"])
            slug = slugify(name) if payload.name else str(existing["slug"])
            icon = payload.icon.strip() if payload.icon else str(existing["icon"])
            color = payload.color.strip() if payload.color else str(existing["color"])
            desc = (
                payload.description.strip()
                if payload.description is not None
                else str(existing["description"])
            )
            conn.execute(
                """
                UPDATE categories
                SET name = ?, slug = ?, icon = ?, color = ?, description = ?
                WHERE id = ?
                """,
                (name, slug, icon, color, desc, category_id),
            )
            cnt_row = conn.execute(
                "SELECT COUNT(*) AS cnt FROM bookmarks WHERE category_id = ?", (category_id,)
            ).fetchone()
            return CategoryOut(
                id=category_id,
                name=name,
                slug=slug,
                icon=icon,
                color=color,
                description=desc,
                sort_order=int(existing["sort_order"]),
                bookmark_count=int(cnt_row["cnt"]) if cnt_row else 0,
            )

    def delete_category(self, category_id: int) -> bool:
        with self._write_lock, self._connect() as conn:
            row = conn.execute(
                "SELECT slug FROM categories WHERE id = ?", (category_id,)
            ).fetchone()
            if not row or row["slug"] == "uncategorized":
                return False
            uncat_id = self._uncategorized_id(conn)
            conn.execute(
                "UPDATE bookmarks SET category_id = ? WHERE category_id = ?",
                (uncat_id, category_id),
            )
            cur = conn.execute("DELETE FROM categories WHERE id = ?", (category_id,))
            return cur.rowcount > 0

    def list_tags(self, limit: int = 50) -> list[TagOut]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT t.id, t.name, COUNT(bt.bookmark_id) AS bookmark_count
                FROM tags t
                JOIN bookmark_tags bt ON bt.tag_id = t.id
                GROUP BY t.id
                ORDER BY bookmark_count DESC, t.name ASC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [
                TagOut(
                    id=int(r["id"]),
                    name=str(r["name"]),
                    bookmark_count=int(r["bookmark_count"]),
                )
                for r in rows
            ]

    def list_sessions(self, limit: int = 50) -> list[TabSessionOut]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT s.*, COUNT(b.id) AS live_count
                FROM tab_sessions s
                LEFT JOIN bookmarks b ON b.session_id = s.id
                GROUP BY s.id
                ORDER BY s.created_at DESC, s.id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            sessions: list[TabSessionOut] = []
            for r in rows:
                sid = int(r["id"])
                previews = conn.execute(
                    "SELECT title FROM bookmarks WHERE session_id = ? ORDER BY id ASC LIMIT 4",
                    (sid,),
                ).fetchall()
                sessions.append(
                    TabSessionOut(
                        id=sid,
                        name=str(r["name"]),
                        source=str(r["source"]),
                        tab_count=int(r["live_count"] or r["tab_count"]),
                        created_at=str(r["created_at"]),
                        bookmarks_preview=[str(p["title"]) for p in previews],
                    )
                )
            return sessions

    def delete_session(self, session_id: int) -> bool:
        with self._write_lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM tab_sessions WHERE id = ?", (session_id,))
            return cur.rowcount > 0

    def get_stats(self, ai_providers: list[str], llm_mode: str) -> StatsOut:
        with self._connect() as conn:
            counts = conn.execute(
                """
                SELECT
                    COUNT(*) AS total,
                    SUM(CASE WHEN status = 'inbox' THEN 1 ELSE 0 END) AS inbox,
                    SUM(CASE WHEN status = 'saved' THEN 1 ELSE 0 END) AS saved,
                    SUM(CASE WHEN status = 'archived' THEN 1 ELSE 0 END) AS archived,
                    SUM(CASE WHEN is_favorite = 1 THEN 1 ELSE 0 END) AS favorites,
                    SUM(CASE WHEN ai_status IN ('pending', 'processing') THEN 1 ELSE 0 END)
                        AS pending_ai,
                    SUM(CASE WHEN ai_status = 'failed' THEN 1 ELSE 0 END) AS failed_ai
                FROM bookmarks
                """
            ).fetchone()
            sess_row = conn.execute("SELECT COUNT(*) AS cnt FROM tab_sessions").fetchone()
            domain_rows = conn.execute(
                """
                SELECT domain, COUNT(*) AS count
                FROM bookmarks
                GROUP BY domain
                ORDER BY count DESC, domain ASC
                LIMIT 12
                """
            ).fetchall()

        return StatsOut(
            total=int(counts["total"] or 0),
            inbox=int(counts["inbox"] or 0),
            saved=int(counts["saved"] or 0),
            archived=int(counts["archived"] or 0),
            favorites=int(counts["favorites"] or 0),
            pending_ai=int(counts["pending_ai"] or 0),
            failed_ai=int(counts["failed_ai"] or 0),
            sessions=int(sess_row["cnt"] if sess_row else 0),
            categories=self.list_categories(),
            top_tags=self.list_tags(limit=35),
            top_domains=[
                {"domain": str(r["domain"]), "count": int(r["count"])} for r in domain_rows
            ],
            ai_providers=ai_providers,
            llm_mode=llm_mode,
        )

    def import_chrome_html(
        self,
        html_content: str,
        *,
        auto_enrich: bool = True,
        session_name: str | None = None,
    ) -> tuple[ImportHtmlResponse, list[int]]:
        """Parse Chrome / Netscape exported bookmarks HTML and save entries."""
        soup = BeautifulSoup(html_content, "lxml")
        links = soup.find_all("a")
        extracted: list[tuple[str, str, list[str]]] = []

        for link in links:
            href = str(link.get("href") or "").strip()
            if not href.startswith(("http://", "https://")):
                continue
            title = link.get_text(" ", strip=True) or href
            # Look up enclosing folder heading (<H3>) as an initial tag if helpful.
            folder_tags: list[str] = []
            parent_dl = link.find_parent("dl")
            if parent_dl:
                prev_h3 = parent_dl.find_previous_sibling("h3")
                if not prev_h3 and parent_dl.parent and parent_dl.parent.name == "dt":
                    prev_h3 = parent_dl.parent.find("h3", recursive=False)
                if not prev_h3:
                    prev_dt = parent_dl.find_previous_sibling("dt")
                    if prev_dt:
                        prev_h3 = prev_dt.find("h3", recursive=False)
                if prev_h3:
                    folder_name = prev_h3.get_text(" ", strip=True)
                    if folder_name.lower() not in (
                        "bookmarks bar",
                        "bookmarks",
                        "other bookmarks",
                        "lesezeichenleiste",
                        "weitere lesezeichen",
                    ):
                        tag = clean_tag(folder_name)
                        if tag:
                            folder_tags.append(tag)
            extracted.append((href, title[:500], folder_tags))

        now = utc_now_iso()
        session_id: int | None = None
        session_out: TabSessionOut | None = None
        if extracted:
            label = (session_name or "").strip() or (
                f"Chrome Import · {datetime.now(UTC).strftime('%b %d, %H:%M UTC')} "
                f"({len(extracted)} links)"
            )
            with self._write_lock, self._connect() as conn:
                cur = conn.execute(
                    "INSERT INTO tab_sessions (name, source, tab_count, created_at) "
                    "VALUES (?, 'chrome-import', ?, ?)",
                    (label, len(extracted), now),
                )
                session_id = int(cur.lastrowid or 0)
                session_out = TabSessionOut(
                    id=session_id,
                    name=label,
                    source="chrome-import",
                    tab_count=len(extracted),
                    created_at=now,
                    bookmarks_preview=[t for _, t, _ in extracted[:4]],
                )

        created = 0
        duplicates = 0
        skipped = 0
        new_ids: list[int] = []

        for href, title, folder_tags in extracted:
            try:
                res = self.create_bookmark(
                    BookmarkCreate(
                        url=href,
                        title=title,
                        tags=folder_tags,
                        status="saved",
                        auto_enrich=auto_enrich,
                    ),
                    session_id=session_id,
                )
                if res.already_existed:
                    duplicates += 1
                else:
                    created += 1
                    if auto_enrich:
                        new_ids.append(res.bookmark.id)
            except ValueError:
                skipped += 1

        return (
            ImportHtmlResponse(
                session=session_out,
                created_count=created,
                duplicate_count=duplicates,
                skipped_count=skipped,
            ),
            new_ids,
        )

    def export_all(self) -> dict[str, Any]:
        bookmarks = self.list_bookmarks(limit=10000, offset=0).items
        return {
            "exported_at": utc_now_iso(),
            "categories": [c.model_dump() for c in self.list_categories()],
            "sessions": [s.model_dump() for s in self.list_sessions(limit=500)],
            "bookmarks": [b.model_dump() for b in bookmarks],
        }
