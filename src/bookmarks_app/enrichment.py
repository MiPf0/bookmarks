"""Async background worker that fetches web pages and runs AI enrichment."""

from __future__ import annotations

import asyncio
import logging

from bookmarks_app.config import Settings
from bookmarks_app.db import BookmarkStore
from bookmarks_app.fetcher import fetch_page_metadata
from bookmarks_app.llm import LLMGateway

logger = logging.getLogger(__name__)


class EnrichmentWorker:
    """Bounded concurrency queue for fetching and AI-enriching saved bookmarks."""

    def __init__(self, store: BookmarkStore, llm: LLMGateway, settings: Settings) -> None:
        self.store = store
        self.llm = llm
        self.settings = settings
        self._semaphore = asyncio.Semaphore(max(1, settings.enrichment_concurrency))
        self._inflight: set[int] = set()
        self._tasks: set[asyncio.Task[None]] = set()

    def enqueue(self, bookmark_id: int) -> None:
        if bookmark_id in self._inflight:
            return
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        self._inflight.add(bookmark_id)
        task = loop.create_task(self._run_one(bookmark_id), name=f"enrich-{bookmark_id}")
        self._tasks.add(task)
        task.add_done_callback(self._on_done)

    def enqueue_many(self, bookmark_ids: list[int]) -> int:
        queued = 0
        for bid in bookmark_ids:
            if bid not in self._inflight:
                self.enqueue(bid)
                queued += 1
        return queued

    def recover_pending(self, include_failed: bool = False) -> int:
        ids = self.store.list_pending_enrichment_ids(include_failed=include_failed)
        return self.enqueue_many(ids)

    async def shutdown(self) -> None:
        for task in list(self._tasks):
            task.cancel()
        if self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks.clear()
        self._inflight.clear()

    def _on_done(self, task: asyncio.Task[None]) -> None:
        self._tasks.discard(task)
        if not task.cancelled():
            exc = task.exception()
            if exc:
                logger.error("Enrichment task crashed: %s", exc)

    async def _run_one(self, bookmark_id: int) -> None:
        try:
            async with self._semaphore:
                bookmark = await asyncio.to_thread(self.store.get_bookmark, bookmark_id)
                if not bookmark:
                    return

                await asyncio.to_thread(self.store.mark_ai_status, bookmark_id, "processing", "")

                meta = await fetch_page_metadata(
                    bookmark.url,
                    timeout_seconds=self.settings.fetch_timeout_seconds,
                )

                # Prefer fetched title if the saved title is just a raw domain or URL.
                current_title = bookmark.title.strip()
                is_placeholder_title = (
                    not current_title
                    or current_title == bookmark.domain
                    or current_title.startswith(("http://", "https://"))
                )
                effective_title = (
                    (meta.title if (is_placeholder_title and meta.title) else current_title)
                    or meta.title
                    or bookmark.domain
                )

                categories = await asyncio.to_thread(self.store.list_categories)
                category_names = [c.name for c in categories]

                ai_out, model_used = await self.llm.enrich_bookmark(
                    url=bookmark.url,
                    domain=bookmark.domain,
                    title=effective_title,
                    meta_description=meta.meta_description,
                    content_text=meta.content_text,
                    categories=category_names,
                )

                final_title = ai_out.title.strip() if ai_out.title.strip() else effective_title
                final_lang = ai_out.language.strip() or meta.language

                await asyncio.to_thread(
                    self.store.apply_enrichment,
                    bookmark_id,
                    title=final_title,
                    summary=ai_out.summary,
                    category_name=ai_out.category,
                    tags=ai_out.tags,
                    favicon_url=meta.favicon_url,
                    image_url=meta.image_url,
                    content_text=meta.content_text,
                    reading_time_min=meta.reading_time_min,
                    language=final_lang,
                    ai_model=model_used,
                )
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.exception("Failed enriching bookmark %s", bookmark_id)
            await asyncio.to_thread(self.store.mark_ai_status, bookmark_id, "failed", str(exc))
        finally:
            self._inflight.discard(bookmark_id)
