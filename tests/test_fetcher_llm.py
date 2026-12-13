"""Tests for HTML metadata extraction and heuristic/LLM enrichment."""

from __future__ import annotations

import pytest

from bookmarks_app.config import Settings
from bookmarks_app.fetcher import extract_metadata_from_html
from bookmarks_app.llm import LLMGateway, _extract_json, heuristic_enrich


def test_extract_metadata_from_html() -> None:
    html = """
    <html lang="en-US">
      <head>
        <title>Fallback Title</title>
        <meta property="og:title" content="Deep Dive into SQLite FTS5" />
        <meta property="og:description" content="How to build instant full-text search." />
        <meta property="og:image" content="/images/cover.png" />
        <link rel="icon" href="/favicon.svg" />
      </head>
      <body>
        <article>
          <h1>Deep Dive into SQLite FTS5</h1>
          <p>SQLite FTS5 provides fast full-text indexing with BM25 ranking and snippets.</p>
        </article>
      </body>
    </html>
    """
    meta = extract_metadata_from_html(html, "https://blog.example.com/posts/fts5")
    assert meta.title == "Deep Dive into SQLite FTS5"
    assert meta.meta_description == "How to build instant full-text search."
    assert meta.image_url == "https://blog.example.com/images/cover.png"
    assert meta.favicon_url == "https://blog.example.com/favicon.svg"
    assert meta.language == "en"
    assert "BM25" in meta.content_text


def test_extract_json_handles_fenced_blocks() -> None:
    raw = 'Here you go:\n```json\n{"title": "Test", "category": "AI & Tech"}\n```'
    parsed = _extract_json(raw)
    assert parsed["title"] == "Test"
    assert parsed["category"] == "AI & Tech"


@pytest.mark.asyncio
async def test_llm_gateway_falls_back_to_heuristic_without_keys() -> None:
    cfg = Settings(
        groq_api_key="",
        gemini_api_key="",
        nvidia_api_key="",
        openrouter_api_key="",
    )
    gw = LLMGateway(cfg)
    out, model = await gw.enrich_bookmark(
        url="https://github.com/fastapi/fastapi",
        domain="github.com",
        title="FastAPI framework",
        meta_description="Modern, high-performance Python web framework.",
        content_text="FastAPI is a modern web framework for building APIs with Python.",
        categories=["AI & Tech", "Dev & Tools", "Uncategorized"],
    )
    assert model == "heuristic"
    assert out.category == "Dev & Tools"
    assert "Python" in out.summary


def test_heuristic_enrich_food_category() -> None:
    out, _ = heuristic_enrich(
        url="https://cooking.example.com/15-min-pasta-recipe",
        domain="cooking.example.com",
        title="15 Minute Garlic Pasta Recipe",
        meta_description="Quick weeknight pasta recipe.",
        content_text="",
        categories=["Food & Health", "Uncategorized"],
    )
    assert out.category == "Food & Health"
