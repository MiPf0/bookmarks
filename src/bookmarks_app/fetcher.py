"""Safe web page fetcher and readable content/metadata extractor."""

from __future__ import annotations

import ipaddress
import logging
import math
import socket
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit

import httpx
import trafilatura
from bs4 import BeautifulSoup

logger = logging.getLogger(__name__)

MAX_HTML_BYTES = 2_000_000
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


@dataclass(frozen=True)
class PageMetadata:
    title: str = ""
    meta_description: str = ""
    image_url: str = ""
    favicon_url: str = ""
    content_text: str = ""
    reading_time_min: int | None = None
    language: str = ""
    fetch_error: str = ""


def _is_public_hostname(hostname: str) -> bool:
    """Block loopback/private/link-local SSRF targets while still allowing saving them."""
    lower = hostname.lower()
    if lower in ("localhost", "127.0.0.1", "::1") or lower.endswith(".local"):
        return False
    try:
        ip = ipaddress.ip_address(lower)
        return not (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved)
    except ValueError:
        pass
    try:
        infos = socket.getaddrinfo(hostname, None, type=socket.SOCK_STREAM)
        for info in infos:
            addr = str(info[4][0])
            ip = ipaddress.ip_address(addr)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                return False
    except OSError:
        return True
    return True


def _pick_meta(soup: BeautifulSoup, *selectors: tuple[str, str]) -> str:
    for attr_name, attr_val in selectors:
        tag = soup.find("meta", attrs={attr_name: attr_val})
        if tag and tag.get("content"):
            content = str(tag["content"]).strip()
            if content:
                return content
    return ""


def _pick_favicon(soup: BeautifulSoup, base_url: str) -> str:
    links = soup.find_all("link")
    for target in ("apple-touch-icon", "shortcut icon", "icon"):
        for link in links:
            rel_val = link.get("rel")
            if not rel_val:
                continue
            rel_text = (
                " ".join(rel_val).lower() if isinstance(rel_val, list) else str(rel_val).lower()
            )
            if target in rel_text and link.get("href"):
                href = str(link["href"]).strip()
                if href and not href.startswith("data:"):
                    return urljoin(base_url, href)
    parts = urlsplit(base_url)
    return f"{parts.scheme}://{parts.netloc}/favicon.ico"


def extract_metadata_from_html(html: str, base_url: str) -> PageMetadata:
    soup = BeautifulSoup(html, "lxml")

    og_title = _pick_meta(soup, ("property", "og:title"), ("name", "twitter:title"))
    doc_title = soup.title.get_text(" ", strip=True) if soup.title else ""
    title = og_title or doc_title

    meta_description = _pick_meta(
        soup,
        ("property", "og:description"),
        ("name", "description"),
        ("name", "twitter:description"),
    )

    raw_image = _pick_meta(
        soup,
        ("property", "og:image"),
        ("property", "og:image:url"),
        ("name", "twitter:image"),
    )
    image_url = (
        urljoin(base_url, raw_image) if raw_image and not raw_image.startswith("data:") else ""
    )

    favicon_url = _pick_favicon(soup, base_url)

    html_tag = soup.find("html")
    lang_raw = str(html_tag.get("lang") or "") if html_tag else ""
    language = lang_raw.split("-")[0].strip().lower()[:8]

    extracted = trafilatura.extract(
        html,
        url=base_url,
        include_comments=False,
        include_tables=True,
        favor_recall=True,
    )
    content_text = (extracted or "").strip()

    if not content_text:
        for noisy in soup(["script", "style", "noscript", "svg", "nav", "footer"]):
            noisy.decompose()
        body_text = soup.get_text(" ", strip=True)
        content_text = " ".join(body_text.split())[:15000]

    words = len(content_text.split())
    reading_time_min = max(1, math.ceil(words / 220)) if words >= 60 else None

    return PageMetadata(
        title=title[:500],
        meta_description=meta_description[:1000],
        image_url=image_url[:2048],
        favicon_url=favicon_url[:2048],
        content_text=content_text[:20000],
        reading_time_min=reading_time_min,
        language=language,
    )


async def fetch_page_metadata(url: str, timeout_seconds: float = 12.0) -> PageMetadata:
    parts = urlsplit(url)
    if not parts.hostname or not _is_public_hostname(parts.hostname):
        return PageMetadata(fetch_error="Skipped fetch for private/local host")

    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9,de;q=0.8",
    }

    try:
        async with (
            httpx.AsyncClient(
                timeout=httpx.Timeout(timeout_seconds),
                follow_redirects=True,
                max_redirects=5,
            ) as client,
            client.stream("GET", url, headers=headers) as resp,
        ):
            if resp.status_code >= 400:
                return PageMetadata(fetch_error=f"HTTP {resp.status_code}")

            content_type = resp.headers.get("content-type", "").lower()
            if "text/html" not in content_type and "xhtml" not in content_type:
                return PageMetadata(fetch_error=f"Non-HTML content: {content_type[:60]}")

            chunks: list[bytes] = []
            total = 0
            async for chunk in resp.aiter_bytes():
                chunks.append(chunk)
                total += len(chunk)
                if total >= MAX_HTML_BYTES:
                    break
            raw_bytes = b"".join(chunks)
            encoding = resp.encoding or "utf-8"
            html = raw_bytes.decode(encoding, errors="replace")
            final_url = str(resp.url)
    except Exception as exc:
        logger.debug("Fetch failed for %s: %s", url, exc)
        return PageMetadata(fetch_error=str(exc)[:200])

    return extract_metadata_from_html(html, final_url)
