"""CLI entrypoint for TabVault (`python -m bookmarks_app serve|healthcheck`)."""

from __future__ import annotations

import argparse
import logging
import sys

import httpx
import uvicorn

from bookmarks_app.api import create_app
from bookmarks_app.config import Settings


def cmd_serve(reload_flag: bool) -> None:
    settings = Settings()
    logging.basicConfig(
        level=getattr(logging, settings.log_level.upper(), logging.INFO),
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    if reload_flag:
        uvicorn.run(
            "bookmarks_app.api:create_app",
            factory=True,
            host=settings.host,
            port=settings.port,
            reload=True,
        )
    else:
        app = create_app(settings)
        uvicorn.run(app, host=settings.host, port=settings.port)


def cmd_healthcheck() -> int:
    settings = Settings()
    url = f"http://127.0.0.1:{settings.port}/api/health"
    try:
        resp = httpx.get(url, timeout=5.0)
        return 0 if resp.status_code == 200 else 1
    except Exception:
        return 1


def main() -> None:
    parser = argparse.ArgumentParser(prog="bookmarks_app")
    sub = parser.add_subparsers(dest="command", required=True)

    serve_p = sub.add_parser("serve", help="Run the TabVault server")
    serve_p.add_argument("--reload", action="store_true", help="Enable auto-reload for dev")

    sub.add_parser("healthcheck", help="Check local HTTP health endpoint")

    args = parser.parse_args()
    if args.command == "serve":
        cmd_serve(reload_flag=bool(args.reload))
    elif args.command == "healthcheck":
        sys.exit(cmd_healthcheck())


if __name__ == "__main__":
    main()
