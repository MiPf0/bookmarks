import { useEffect, useState } from "react";
import {
  BookOpen,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api";
import type { Bookmark, BookmarkDetail, BookmarkStatus, Category } from "../types";
import { faviconFallbackUrl, formatRelativeDate } from "../utils";

interface BookmarkDrawerProps {
  bookmarkId: number | null;
  categories: Category[];
  onClose: () => void;
  onUpdated: (bookmark: Bookmark) => void;
  onDeleted: (id: number) => void;
  onCopyUrl: (url: string) => void;
}

export function BookmarkDrawer({
  bookmarkId,
  categories,
  onClose,
  onUpdated,
  onDeleted,
  onCopyUrl,
}: BookmarkDrawerProps) {
  const [detail, setDetail] = useState<BookmarkDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [tab, setTab] = useState<"details" | "reader">("details");

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [notes, setNotes] = useState("");
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [status, setStatus] = useState<BookmarkStatus>("inbox");
  const [isFavorite, setIsFavorite] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [newTag, setNewTag] = useState("");

  useEffect(() => {
    if (bookmarkId === null) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setTab("details");
      try {
        const data = await api.getBookmark(bookmarkId);
        if (cancelled) return;
        setDetail(data);
        setTitle(data.title);
        setSummary(data.summary);
        setNotes(data.notes);
        setCategoryId(data.category_id);
        setStatus(data.status);
        setIsFavorite(data.is_favorite);
        setTags(data.tags);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [bookmarkId]);

  if (bookmarkId === null) return null;

  const handleSave = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      const updated = await api.updateBookmark(detail.id, {
        title: title.trim() || detail.title,
        summary,
        notes,
        category_id: categoryId,
        status,
        is_favorite: isFavorite,
        tags,
      });
      setDetail((prev) => (prev ? { ...prev, ...updated } : null));
      onUpdated(updated);
    } finally {
      setSaving(false);
    }
  };

  const handleReEnrich = async () => {
    if (!detail) return;
    setEnriching(true);
    try {
      const updated = await api.enrichBookmark(detail.id);
      setDetail((prev) => (prev ? { ...prev, ...updated } : null));
      onUpdated(updated);
    } finally {
      setEnriching(false);
    }
  };

  const handleDelete = async () => {
    if (!detail) return;
    await api.deleteBookmark(detail.id);
    onDeleted(detail.id);
    onClose();
  };

  const addTag = () => {
    const cleaned = newTag
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    if (cleaned && !tags.includes(cleaned)) {
      setTags([...tags, cleaned]);
    }
    setNewTag("");
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/35 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#0f1219]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-5 py-3.5 dark:border-zinc-800/80">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("details")}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                tab === "details"
                  ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                  : "text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Details
            </button>
            <button
              type="button"
              onClick={() => setTab("reader")}
              disabled={!detail?.content_text}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-40 ${
                tab === "reader"
                  ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                  : "text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Reader Copy
            </button>
          </div>

          <div className="flex items-center gap-1">
            {detail && (
              <>
                <button
                  type="button"
                  title="Copy URL"
                  onClick={() => onCopyUrl(detail.url)}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                >
                  <Copy className="h-4 w-4" />
                </button>
                <a
                  href={detail.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void api.recordVisit(detail.id)}
                  title="Open in new tab"
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-indigo-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-indigo-400"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {loading || !detail ? (
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
          </div>
        ) : tab === "reader" ? (
          <div className="flex-1 overflow-y-auto px-6 py-5">
            <div className="mb-3 flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <img
                src={detail.favicon_url || faviconFallbackUrl(detail.domain)}
                alt=""
                className="h-4 w-4 rounded"
              />
              <span>{detail.domain}</span>
              {detail.reading_time_min && <span>· {detail.reading_time_min} min read</span>}
            </div>
            <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">
              {detail.title}
            </h2>
            <div className="mt-4 whitespace-pre-wrap text-sm leading-7 text-zinc-700 dark:text-zinc-300">
              {detail.content_text}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {/* URL + AI badge */}
            <div className="flex items-start justify-between gap-3 rounded-xl border border-zinc-200/80 bg-stone-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div className="flex min-w-0 items-center gap-2.5">
                <img
                  src={detail.favicon_url || faviconFallbackUrl(detail.domain)}
                  alt=""
                  className="h-5 w-5 shrink-0 rounded"
                />
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-zinc-700 dark:text-zinc-200">
                    {detail.domain}
                  </div>
                  <a
                    href={detail.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate text-[11px] text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    {detail.url}
                  </a>
                </div>
              </div>
              <button
                type="button"
                onClick={handleReEnrich}
                disabled={enriching}
                className="flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${enriching ? "animate-spin" : ""}`} />
                Re-run AI
              </button>
            </div>

            {detail.image_url && (
              <div className="overflow-hidden rounded-xl border border-zinc-200/80 dark:border-zinc-800">
                <img
                  src={detail.image_url}
                  alt=""
                  className="max-h-44 w-full object-cover"
                />
              </div>
            )}

            {/* Status & Favorite row */}
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                {(["inbox", "saved", "archived"] as BookmarkStatus[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatus(s)}
                    className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition ${
                      status === s
                        ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100"
                        : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                    }`}
                  >
                    {s === "saved" ? "Library" : s}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setIsFavorite((prev) => !prev)}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  isFavorite
                    ? "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300"
                    : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
                }`}
              >
                <Star className={`h-3.5 w-3.5 ${isFavorite ? "fill-current" : ""}`} />
                {isFavorite ? "Favorited" : "Favorite"}
              </button>
            </div>

            {/* Title */}
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            {/* Category */}
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Category
              </label>
              <select
                value={categoryId ?? ""}
                onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : null)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            {/* AI Summary */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  <Sparkles className="h-3 w-3 text-indigo-500" />
                  AI Description
                </label>
                {detail.ai_model && (
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                    {detail.ai_model}
                  </span>
                )}
              </div>
              <textarea
                rows={3}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Concise summary of why this page is useful…"
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            {/* Tags */}
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Tags
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                  >
                    #{t}
                    <button
                      type="button"
                      onClick={() => setTags(tags.filter((x) => x !== t))}
                      className="text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-200"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  placeholder="Add tag and press Enter…"
                  className="flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
                <button
                  type="button"
                  onClick={addTag}
                  className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Personal Notes */}
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Personal Notes
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Why did you save this? Any follow-up thoughts…"
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            {/* Metadata Footer */}
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-stone-50 p-3 text-[11px] text-zinc-500 dark:bg-zinc-900/60 dark:text-zinc-400">
              <div>Saved: {formatRelativeDate(detail.created_at)}</div>
              <div>Visits: {detail.visit_count}</div>
              <div>Times stashed: {detail.saved_count}</div>
              {detail.session_name && (
                <div className="col-span-2 truncate">Session: {detail.session_name}</div>
              )}
            </div>
          </div>
        )}

        {/* Sticky Drawer Footer */}
        {detail && (
          <div className="flex items-center justify-between border-t border-zinc-200/80 px-5 py-3 dark:border-zinc-800/80">
            <button
              type="button"
              onClick={handleDelete}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save Changes
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
