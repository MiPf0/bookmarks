import { useState, type FormEvent } from "react";
import {
  Check,
  Chrome,
  Copy,
  Download,
  FileUp,
  Layers,
  Link2,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api";
import type { Category } from "../types";
import { CATEGORY_COLOR_CHOICES, CATEGORY_ICON_CHOICES, getCategoryIcon } from "../utils";

/* -------------------------------------------------------------------------- */
/* Add / Bulk Paste Bookmark Modal                                            */
/* -------------------------------------------------------------------------- */

interface AddBookmarkModalProps {
  open: boolean;
  categories: Category[];
  onClose: () => void;
  onAdded: (message: string) => void;
}

export function AddBookmarkModal({ open, categories, onClose, onAdded }: AddBookmarkModalProps) {
  const [mode, setMode] = useState<"single" | "bulk">("single");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [bulkUrls, setBulkUrls] = useState("");
  const [sessionName, setSessionName] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const resetAndClose = () => {
    setUrl("");
    setTitle("");
    setBulkUrls("");
    setSessionName("");
    setCategoryId("");
    setNotes("");
    setError("");
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const catId = categoryId ? Number(categoryId) : null;
      if (mode === "single") {
        if (!url.trim()) {
          setError("Please enter a URL.");
          return;
        }
        const res = await api.createBookmark({
          url: url.trim(),
          title: title.trim() || undefined,
          notes: notes.trim(),
          category_id: catId,
          auto_enrich: true,
        });
        onAdded(
          res.already_existed
            ? "Already in TabVault — moved to top & incremented stash count."
            : "Saved! AI is categorizing & summarizing…",
        );
        resetAndClose();
      } else {
        const lines = bulkUrls
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length === 0) {
          setError("Paste at least one URL (one per line).");
          return;
        }
        const res = await api.createBatch({
          tabs: lines.map((line) => ({ url: line })),
          session_name: sessionName.trim() || undefined,
          source: "bulk-paste",
          category_id: catId,
          notes: notes.trim(),
          auto_enrich: true,
        });
        onAdded(
          `Stashed ${res.created_count} new link${res.created_count === 1 ? "" : "s"}${
            res.duplicate_count ? ` (${res.duplicate_count} already saved)` : ""
          } — AI enriching…`,
        );
        resetAndClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save bookmark");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45 backdrop-blur-[2px]" onClick={resetAndClose} />
      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#12151e]">
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-5 py-4 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMode("single")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === "single"
                  ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                  : "text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              Single Link
            </button>
            <button
              type="button"
              onClick={() => setMode("bulk")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === "bulk"
                  ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                  : "text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Bulk Stash URLs
            </button>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {mode === "single" ? (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  URL
                </label>
                <input
                  type="text"
                  autoFocus
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.com/interesting-article"
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Title <span className="font-normal text-zinc-400">(optional — AI fetches it)</span>
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Leave blank to auto-detect"
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Session Name <span className="font-normal text-zinc-400">(optional)</span>
                </label>
                <input
                  type="text"
                  value={sessionName}
                  onChange={(e) => setSessionName(e.target.value)}
                  placeholder="e.g. Afternoon AI research tabs"
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Paste URLs (one per line)
                </label>
                <textarea
                  rows={5}
                  autoFocus
                  value={bulkUrls}
                  onChange={(e) => setBulkUrls(e.target.value)}
                  placeholder={"https://github.com/...\nhttps://docs.python.org/...\nhttps://..."}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>
            </>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Category
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                <option value="">✨ Let AI categorize</option>
                {categories
                  .filter((c) => c.slug !== "uncategorized")
                  .map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Quick Note <span className="font-normal text-zinc-400">(optional)</span>
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Why I saved this…"
                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <span className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
              Auto-generates summary, tags & full-text index
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-lg px-3.5 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {mode === "single" ? "Save Bookmark" : "Stash All"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Chrome Extension Install Modal                                             */
/* -------------------------------------------------------------------------- */

interface ExtensionModalProps {
  open: boolean;
  onClose: () => void;
}

export function ExtensionModal({ open, onClose }: ExtensionModalProps) {
  const [copied, setCopied] = useState(false);
  if (!open) return null;

  const serverUrl = window.location.origin;

  const copyOrigin = async () => {
    await navigator.clipboard.writeText(serverUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-[#12151e]">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
              <Chrome className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                TabVault Chrome Extension
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                1-click save &amp; close current tab, or stash all open tabs at once.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-3 text-xs text-zinc-600 dark:text-zinc-300">
          <div className="rounded-xl border border-zinc-200/80 bg-stone-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="font-semibold text-zinc-800 dark:text-zinc-100">
              Quick 3-Step Install (no Chrome Web Store needed)
            </div>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4">
              <li>
                Download &amp; unzip the extension below (pre-configured for your server), or load
                the <code className="rounded bg-zinc-200/70 px-1 dark:bg-zinc-800">chrome-extension/</code>{" "}
                folder directly from your repo.
              </li>
              <li>
                Open{" "}
                <code className="rounded bg-zinc-200/70 px-1 dark:bg-zinc-800">
                  chrome://extensions
                </code>{" "}
                and turn on <strong>Developer mode</strong> (top right).
              </li>
              <li>
                Click <strong>Load unpacked</strong>, select the unzipped folder, and pin the
                TabVault icon to your toolbar!
              </li>
            </ol>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-zinc-200/80 px-3.5 py-2.5 dark:border-zinc-800">
            <div className="min-w-0">
              <div className="text-[11px] text-zinc-400">Your TabVault Server URL</div>
              <div className="truncate font-mono text-xs text-zinc-800 dark:text-zinc-200">
                {serverUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={copyOrigin}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            <div className="rounded-lg bg-zinc-50 p-2.5 dark:bg-zinc-900">
              <div className="font-semibold text-zinc-700 dark:text-zinc-200">Alt+Shift+S</div>
              Save &amp; close current tab instantly
            </div>
            <div className="rounded-lg bg-zinc-50 p-2.5 dark:bg-zinc-900">
              <div className="font-semibold text-zinc-700 dark:text-zinc-200">Popup Stash</div>
              Pick tabs or stash entire window into a Session
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3.5 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Close
          </button>
          <a
            href="/api/extension/download"
            download="tabvault-chrome-extension.zip"
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Download className="h-3.5 w-3.5" />
            Download Extension (.zip)
          </a>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Import / Export Modal                                                      */
/* -------------------------------------------------------------------------- */

interface ImportExportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (message: string) => void;
}

export function ImportExportModal({ open, onClose, onImported }: ImportExportModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [autoEnrich, setAutoEnrich] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const handleImport = async () => {
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const res = await api.importChromeHtml(file, autoEnrich);
      onImported(
        `Imported ${res.created_count} bookmarks (${res.duplicate_count} duplicates skipped).`,
      );
      setFile(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-[#12151e]">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
            Import &amp; Backup
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-dashed border-zinc-300 bg-stone-50/70 p-4 text-center dark:border-zinc-700 dark:bg-zinc-900/50">
            <FileUp className="mx-auto h-6 w-6 text-indigo-500" />
            <div className="mt-2 text-xs font-medium text-zinc-700 dark:text-zinc-200">
              Import Chrome Bookmarks HTML
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              Chrome → Bookmark Manager → ⋮ → Export bookmarks
            </p>
            <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
              <span>{file ? file.name : "Choose bookmarks.html"}</span>
              <input
                type="file"
                accept=".html,.htm"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>

            <label className="mt-3 flex items-center justify-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={autoEnrich}
                onChange={(e) => setAutoEnrich(e.target.checked)}
                className="rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
              />
              Auto-categorize &amp; summarize with AI in background
            </label>

            {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}

            <button
              type="button"
              disabled={!file || uploading}
              onClick={handleImport}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-40"
            >
              {uploading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Import Bookmarks
            </button>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-zinc-200/80 px-4 py-3 dark:border-zinc-800">
            <div>
              <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                Export Full Vault
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Download all bookmarks, tags &amp; summaries as JSON.
              </div>
            </div>
            <a
              href="/api/export/json"
              download="tabvault-export.json"
              className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Download className="h-3.5 w-3.5" />
              JSON
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* New Category Modal                                                         */
/* -------------------------------------------------------------------------- */

interface NewCategoryModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export function NewCategoryModal({ open, onClose, onCreated }: NewCategoryModalProps) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("folder");
  const [color, setColor] = useState("#6366f1");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      await api.createCategory({ name: name.trim(), icon, color, description: description.trim() });
      setName("");
      setDescription("");
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create category");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-[#12151e]">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">New Category</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="mt-4 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Name
            </label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Homelab & Self-Hosting"
              className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Color
            </label>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLOR_CHOICES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-6 w-6 rounded-full transition ${
                    color === c ? "scale-110 ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-zinc-900" : ""
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Icon
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_ICON_CHOICES.map((k) => {
                const Icon = getCategoryIcon(k);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setIcon(k)}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                      icon === k
                        ? "border-indigo-500 bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300"
                        : "border-zinc-200 text-zinc-500 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                );
              })}
            </div>
          </div>

          {error && <p className="text-xs text-rose-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              Create Category
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
