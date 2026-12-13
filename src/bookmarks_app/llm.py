"""Free-first OpenAI-compatible LLM gateway for bookmark categorization & summarization."""

from __future__ import annotations

import json
import logging
import re
import time
from typing import Any

import httpx
from pydantic import BaseModel, Field

from bookmarks_app.config import ProviderSpec, Settings

logger = logging.getLogger(__name__)

JSON_FENCE_RE = re.compile(r"```(?:json)?\s*(\{.*?\})\s*```", re.DOTALL)


class AIEnrichmentOutput(BaseModel):
    title: str = Field(default="", max_length=300)
    summary: str = Field(default="", max_length=600)
    category: str = Field(default="Uncategorized", max_length=80)
    tags: list[str] = Field(default_factory=list, max_length=8)
    language: str = Field(default="", max_length=16)


def _is_free(spec: ProviderSpec, model: str) -> bool:
    if spec.free:
        return True
    return spec.name == "openrouter" and model.endswith(":free")


def _extract_json(raw: str) -> dict[str, Any]:
    text = raw.strip()
    if not text:
        raise ValueError("Empty LLM response")
    fenced = JSON_FENCE_RE.search(text)
    if fenced:
        data = json.loads(fenced.group(1))
        if isinstance(data, dict):
            return data
    try:
        data = json.loads(text)
        if isinstance(data, dict):
            return data
    except json.JSONDecodeError:
        pass
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        data = json.loads(text[start : end + 1])
        if isinstance(data, dict):
            return data
    raise ValueError("No valid JSON object found in LLM output")


def heuristic_enrich(
    *,
    url: str,
    domain: str,
    title: str,
    meta_description: str,
    content_text: str,
    categories: list[str],
) -> tuple[AIEnrichmentOutput, str]:
    """Deterministic zero-cost fallback when no LLM API keys are available."""
    haystack = f"{url} {domain} {title} {meta_description}".lower()

    rules: list[tuple[str, tuple[str, ...], list[str]]] = [
        (
            "AI & Tech",
            (
                "openai",
                "anthropic",
                "claude",
                "gemini",
                "llm",
                "huggingface",
                "ollama",
                "arxiv",
                "machine learning",
                "ai ",
            ),
            ["ai", "tech"],
        ),
        (
            "Dev & Tools",
            (
                "github.com",
                "gitlab",
                "stackoverflow",
                "docker",
                "python",
                "typescript",
                "react",
                "fastapi",
                "kubernetes",
                "npmjs",
                "pypi",
            ),
            ["dev", "tools"],
        ),
        (
            "Finance & Investing",
            ("finance", "etf", "stock", "invest", "bank", "tax", "crypto", "broker", "portfolio"),
            ["finance"],
        ),
        (
            "Food & Health",
            ("recipe", "rezept", "cook", "kitchen", "nutrition", "workout", "fitness", "health"),
            ["food", "health"],
        ),
        (
            "Shopping & Gear",
            ("amazon", "shop", "store", "buy", "price", "geizhals", "idealo", "review"),
            ["shopping"],
        ),
        (
            "Design & Media",
            ("figma", "dribbble", "behance", "youtube.com", "vimeo", "spotify", "design", "ui"),
            ["design", "media"],
        ),
        (
            "Reference & Docs",
            ("docs.", "documentation", "wikipedia.org", "mdn", "manual", "reference", "wiki"),
            ["docs", "reference"],
        ),
        (
            "Travel & Life",
            ("booking", "airbnb", "flight", "hotel", "travel", "maps", "trip", "vienna", "wien"),
            ["travel"],
        ),
        (
            "Work & Career",
            ("linkedin", "career", "resume", "interview", "management", "meeting", "productivity"),
            ["career", "work"],
        ),
        (
            "Reading & Articles",
            ("substack", "medium.com", "blog", "news", "article", "essay", "newsletter"),
            ["reading", "article"],
        ),
    ]

    picked_cat = "Uncategorized"
    picked_tags: list[str] = []
    available_lower = {c.lower(): c for c in categories}

    for cat_name, keywords, tags in rules:
        if any(k in haystack for k in keywords) and cat_name.lower() in available_lower:
            picked_cat = available_lower[cat_name.lower()]
            picked_tags.extend(tags)
            break

    domain_root = domain.split(".")[0]
    if domain_root and len(domain_root) > 2 and domain_root not in picked_tags:
        picked_tags.append(domain_root)

    summary = meta_description.strip()
    if not summary and content_text:
        snippet = " ".join(content_text.split())[:220]
        summary = f"{snippet}…" if len(content_text) > 220 else snippet
    if not summary:
        summary = f"Saved page from {domain}."

    return (
        AIEnrichmentOutput(
            title=title or domain,
            summary=summary[:400],
            category=picked_cat,
            tags=picked_tags[:5],
            language="",
        ),
        "heuristic",
    )


class LLMGateway:
    """Free-first OpenAI-compatible router with rate-limit resting."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._rest_until: dict[str, float] = {}

    def _ordered_candidates(self) -> list[tuple[ProviderSpec, str]]:
        specs = self.settings.provider_specs()
        chain = self.settings.model_chain()
        mode = self.settings.llm_mode.strip().lower()

        free_list: list[tuple[ProviderSpec, str]] = []
        paid_list: list[tuple[ProviderSpec, str]] = []
        ordered_all: list[tuple[ProviderSpec, str]] = []

        for provider_name, model in chain:
            spec = specs.get(provider_name)
            if not spec or not spec.api_key:
                continue
            item = (spec, model)
            ordered_all.append(item)
            if _is_free(spec, model):
                free_list.append(item)
            else:
                paid_list.append(item)

        if mode == "free-only":
            return free_list
        if mode == "any":
            return ordered_all
        # Default: prefer-free
        return [*free_list, *paid_list]

    async def enrich_bookmark(
        self,
        *,
        url: str,
        domain: str,
        title: str,
        meta_description: str,
        content_text: str,
        categories: list[str],
    ) -> tuple[AIEnrichmentOutput, str]:
        candidates = self._ordered_candidates()
        if not candidates:
            return heuristic_enrich(
                url=url,
                domain=domain,
                title=title,
                meta_description=meta_description,
                content_text=content_text,
                categories=categories,
            )

        categories_str = ", ".join(categories)
        excerpt = content_text[:4500] if content_text else ""

        system_prompt = (
            "You are a concise personal librarian organizing saved Chrome tabs and bookmarks. "
            "Respond with ONLY a valid JSON object matching this exact schema:\n"
            "{\n"
            '  "title": "clean, concise human-readable title",\n'
            '  "summary": "1-2 crisp sentences explaining what this page is and why it is useful. '
            "No filler like 'This page is about'. "
            'Match the page language (English or German).",\n'
            f'  "category": "MUST be exactly one of: {categories_str}",\n'
            '  "tags": ["3-5 lowercase hyphenated topic tags"],\n'
            '  "language": "2-letter ISO code like en or de"\n'
            "}"
        )

        user_prompt = (
            f"URL: {url}\n"
            f"Domain: {domain}\n"
            f"Title: {title}\n"
            f"Meta description: {meta_description or '(none)'}\n"
            f"Page text excerpt:\n{excerpt or '(page text unavailable — infer from URL and title)'}"
        )

        now = time.monotonic()
        errors: list[str] = []

        async with httpx.AsyncClient(timeout=httpx.Timeout(30.0)) as client:
            for spec, model in candidates:
                key = f"{spec.name}:{model}"
                if self._rest_until.get(key, 0.0) > now:
                    continue

                headers = {
                    "Authorization": f"Bearer {spec.api_key}",
                    "Content-Type": "application/json",
                }
                if spec.name == "openrouter":
                    headers["HTTP-Referer"] = "https://github.com/MiPf0/bookmarks"
                    headers["X-Title"] = "TabVault"

                body: dict[str, Any] = {
                    "model": model,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    "temperature": 0.2,
                    "max_tokens": 450,
                }

                try:
                    resp = await client.post(
                        f"{spec.base_url.rstrip('/')}/chat/completions",
                        headers=headers,
                        json=body,
                    )
                    if resp.status_code == 429:
                        retry_after = int(resp.headers.get("retry-after", "60") or "60")
                        self._rest_until[key] = time.monotonic() + min(max(retry_after, 15), 300)
                        errors.append(f"{key}: 429")
                        continue
                    if resp.status_code >= 400:
                        self._rest_until[key] = time.monotonic() + 45
                        errors.append(f"{key}: HTTP {resp.status_code}")
                        continue

                    payload = resp.json()
                    content = str(payload["choices"][0]["message"]["content"] or "")
                    parsed = _extract_json(content)
                    result = AIEnrichmentOutput.model_validate(parsed)

                    # Snap category to an exact match from user's taxonomy.
                    cat_lookup = {c.lower(): c for c in categories}
                    result.category = cat_lookup.get(result.category.lower(), "Uncategorized")

                    return result, key
                except Exception as exc:
                    logger.warning("LLM candidate %s failed: %s", key, exc)
                    self._rest_until[key] = time.monotonic() + 30
                    errors.append(f"{key}: {exc}")

        logger.warning(
            "All LLM candidates failed (%s); falling back to heuristic.", "; ".join(errors)
        )
        return heuristic_enrich(
            url=url,
            domain=domain,
            title=title,
            meta_description=meta_description,
            content_text=content_text,
            categories=categories,
        )
