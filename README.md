# TabVault (`MiPf0/bookmarks`)

Self-hosted AI bookmark & Chrome tab vault designed for **tab bankruptcy → effortless recall**.

## What It Does

- **1-Click Chrome Tab Stashing (`chrome-extension/`)**: Save & close the current tab (`Alt+Shift+S` / `Cmd+Shift+S`), pick specific open tabs, or stash an entire window of tabs into a named session and close them immediately.
- **Instant Full-Text Search (SQLite FTS5)**: Searches titles, AI summaries, tags, domains, personal notes, and extracted readable article content with instant snippet previews.
- **Free-First AI Categorization & Summaries**: Automatically fetches page metadata, preview images, and clean text (`trafilatura`), then routes through your free-first LLM providers (Groq → Google Gemini → NVIDIA → OpenRouter) to generate a crisp 1–2 sentence description, assign a category, and attach smart tags.
- **Modern Web UI**: Visual card grid + compact list view, Inbox triage queue, Favorites, Categories, Tags, Tab Sessions, Reader preview, Chrome HTML bookmark import, and dark/light theme.

## Local Development

```bash
# Backend
uv sync
uv run python -m bookmarks_app serve --reload

# Frontend (in another terminal)
cd frontend
npm install
npm run dev
```

## Chrome Extension Installation

1. Open `chrome://extensions` in Google Chrome.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select the `chrome-extension/` folder (or download the zip directly from the TabVault web UI).
4. Open the extension popup → Settings → verify server URL (`http://100.97.174.48:8033`).
