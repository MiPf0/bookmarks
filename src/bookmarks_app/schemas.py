"""Pydantic schemas for API requests and responses."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

BookmarkStatus = Literal["inbox", "saved", "archived"]
AIStatus = Literal["pending", "processing", "done", "failed"]
SortOption = Literal["newest", "oldest", "most_visited", "title", "relevance"]


class CategoryOut(BaseModel):
    id: int
    name: str
    slug: str
    icon: str
    color: str
    description: str
    sort_order: int
    bookmark_count: int = 0


class CategoryCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    icon: str = Field(default="folder", max_length=40)
    color: str = Field(default="#6366f1", max_length=30)
    description: str = Field(default="", max_length=240)


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    icon: str | None = Field(default=None, max_length=40)
    color: str | None = Field(default=None, max_length=30)
    description: str | None = Field(default=None, max_length=240)


class TagOut(BaseModel):
    id: int
    name: str
    bookmark_count: int = 0


class TabSessionOut(BaseModel):
    id: int
    name: str
    source: str
    tab_count: int
    created_at: str
    bookmarks_preview: list[str] = Field(default_factory=list)


class BookmarkOut(BaseModel):
    id: int
    url: str
    normalized_url: str
    domain: str
    title: str
    summary: str
    notes: str
    category_id: int | None
    category_name: str
    category_color: str
    category_icon: str
    status: BookmarkStatus
    is_favorite: bool
    favicon_url: str
    image_url: str
    reading_time_min: int | None
    language: str
    ai_status: AIStatus
    ai_error: str
    ai_model: str
    session_id: int | None
    session_name: str | None
    saved_count: int
    visit_count: int
    last_visited_at: str | None
    created_at: str
    updated_at: str
    tags: list[str] = Field(default_factory=list)
    snippet: str | None = None
    has_content: bool = False


class BookmarkDetailOut(BookmarkOut):
    content_text: str = ""


class BookmarkCreate(BaseModel):
    url: str = Field(..., min_length=3, max_length=4096)
    title: str | None = Field(default=None, max_length=500)
    notes: str = Field(default="", max_length=4000)
    category_id: int | None = None
    tags: list[str] = Field(default_factory=list)
    status: BookmarkStatus = "inbox"
    favicon_url: str | None = Field(default=None, max_length=2048)
    auto_enrich: bool = True


class BookmarkCreateResult(BaseModel):
    bookmark: BookmarkOut
    already_existed: bool


class BatchTabItem(BaseModel):
    url: str = Field(..., min_length=3, max_length=4096)
    title: str | None = Field(default=None, max_length=500)
    favicon_url: str | None = Field(default=None, max_length=2048)


class BatchCreateRequest(BaseModel):
    tabs: list[BatchTabItem] = Field(..., min_length=1, max_length=500)
    session_name: str | None = Field(default=None, max_length=160)
    source: str = Field(default="chrome-extension", max_length=40)
    category_id: int | None = None
    notes: str = Field(default="", max_length=4000)
    status: BookmarkStatus = "inbox"
    auto_enrich: bool = True


class BatchCreateResponse(BaseModel):
    session: TabSessionOut | None
    created_count: int
    duplicate_count: int
    skipped_count: int
    bookmarks: list[BookmarkOut]


class BookmarkUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=500)
    summary: str | None = Field(default=None, max_length=2000)
    notes: str | None = Field(default=None, max_length=10000)
    category_id: int | None = None
    status: BookmarkStatus | None = None
    is_favorite: bool | None = None
    tags: list[str] | None = None


class BulkActionRequest(BaseModel):
    ids: list[int] = Field(..., min_length=1, max_length=500)
    action: Literal[
        "set_status",
        "set_category",
        "add_tag",
        "favorite",
        "unfavorite",
        "delete",
        "enrich",
    ]
    status: BookmarkStatus | None = None
    category_id: int | None = None
    tag: str | None = None


class BulkActionResponse(BaseModel):
    affected: int


class BookmarkListResponse(BaseModel):
    items: list[BookmarkOut]
    total: int
    limit: int
    offset: int


class StatsOut(BaseModel):
    total: int
    inbox: int
    saved: int
    archived: int
    favorites: int
    pending_ai: int
    failed_ai: int
    sessions: int
    categories: list[CategoryOut]
    top_tags: list[TagOut]
    top_domains: list[dict[str, int | str]]
    ai_providers: list[str]
    llm_mode: str


class HealthOut(BaseModel):
    status: str
    version: str
    bookmarks_count: int
    ai_providers: list[str]


class ImportHtmlResponse(BaseModel):
    session: TabSessionOut | None
    created_count: int
    duplicate_count: int
    skipped_count: int
