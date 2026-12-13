# AGENTS.md — bookmarks (TabVault)

## 1. Project Overview

**TabVault (`bookmarks`)** is a self-hosted AI bookmark and Chrome tab vault running on the homeserver. It is built for rapid tab stashing during the day ("save & close this tab" or "stash all open tabs") combined with automatic AI categorization, concise summaries, and fast full-text search so nothing gets lost.

**Stack:**
- **Backend**: Python 3.12 + FastAPI + SQLite (FTS5 full-text search) + `httpx` + `trafilatura` + free-first LLM gateway (Groq / Google Gemini / NVIDIA / OpenRouter).
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 + Lucide icons, served directly by the single FastAPI container.
- **Chrome Extension**: Manifest V3 extension (`chrome-extension/`) for 1-click single-tab and multi-tab stashing & closing, also downloadable as a `.zip` from `/api/extension/download`.

## 2. Remote Development (Homeserver)

```bash
ssh mike@homeserver
```

### Access URLs (Tailscale VPN)

- **Web Application**: `http://100.97.174.48:8033/`
- **Backend API Docs**: `http://100.97.174.48:8033/docs`

> **IMPORTANT**: Do **NOT** use `homeserver:...` or `192.168...` for web access from the home Mac machine. Always use `http://100.97.174.48:8033/`.

### Container & Storage Layout

- **Deploy dir**: `/home/mike/apps/bookmarks/` (`docker-compose.yml` + `.env`)
- **Container**: `bookmarks_app` (`ghcr.io/mipf0/bookmarks:latest`), auto-updated by Watchtower (`com.centurylinklabs.watchtower.enable=true`).
- **Host port**: `8033` bound on the Tailscale IP (`100.97.174.48:8033:8033`).
- **Persistent storage (Synology NAS)**:
  ```text
  /mnt/synology/docker-data/apps/bookmarks/
  └── data/        # SQLite database (bookmarks.db)
  ```
- Runs as `user: "1000:1000"` to match Synology CIFS mount permissions (`mike:mike`, `nobrl`). SQLite uses `journal_mode=DELETE` (SMB/CIFS-safe, avoiding `-shm` WAL locking issues over CIFS).

Rules on homeserver:
1. Inspect before modifying (`docker ps --filter name=bookmarks_app`, `docker logs --tail 100 bookmarks_app`).
2. Only touch `bookmarks_app`. Never touch other apps (`smhub_*`, `agents_*`, `cooking_cards_*`, `paperless-*`, `homeserver_admin`, `watchtower`, etc.).
3. No destructive operations without asking first.
4. Never print `.env` contents or commit secrets/API keys.

## 3. Deployment Pipeline (GitHub Actions → GHCR → Watchtower)

Repository: `https://github.com/MiPf0/bookmarks` (`main` = production).

1. A push to `main` triggers `.github/workflows/ci.yml`:
   - Backend: `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy`, `uv run pytest`.
   - Frontend: `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`.
   - Image build: multi-stage `linux/amd64` image pushed to `ghcr.io/mipf0/bookmarks:latest` and `:sha-<commit>`.
2. Watchtower on the homeserver pulls the new image and recreates `bookmarks_app` automatically.

### Always Push & Verify When Finished

Run all local checks before pushing:

```bash
uv run ruff check .
uv run ruff format --check .
uv run mypy
uv run pytest
cd frontend && npm run typecheck && npm run lint && npm run build && cd ..
```

After pushing to `main`, **always wait for GitHub Actions to finish and confirm `conclusion: "success"`** (fixing and re-pushing if anything fails), then confirm the live container at `http://100.97.174.48:8033/api/health` is healthy.
