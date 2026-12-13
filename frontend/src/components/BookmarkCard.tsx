import { useState } from "react";
import {
  Archive,
  BookmarkCheck,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import type { Bookmark, ViewMode } from "../types";
import {
  domainGradient,
  faviconFallbackUrl,
  formatRelativeDate,
  parseSnippet,
} from "../utils";

interface BookmarkCardProps {
  bookmark: Bookmark;
  viewMode: ViewMode;
  selected: boolean;
  selectionActive: boolean;
  onToggleSelect: (id: number) => void;
  onOpenDetail: (bookmark: Bookmark) => void;
  onVisit: (bookmark: Bookmark) => void;
  onToggleFavorite: (bookmark: Bookmark) => void;
  onSetStatus: (bookmark: Bookmark, status: "saved" | "archived" | "inbox") => void;
  onClickTag: (tag: string) => void;
  onClickCategory: (categoryId: number | null) => void;
  onDelete: (bookmark: Bookmark) => void;
  onCopyUrl: (url: string) => void;
}

function SnippetLine({ snippet }: { snippet: string }) {
  const parts = parseSnippet(snippet);
  return (
    <p className="mt-1.5 line-clamp-2 rounded-md bg-amber-50/90 px-2 py-1 text-[11px] leading-relaxed text-zinc-700 dark:bg-amber-500/10 dark:text-zinc-300">
      {parts.map((part, idx) =>
        part.highlight ? (
          <mark
            key={idx}
            className="rounded bg-amber-200/90 px-0.5 font-medium text-zinc-900 dark:bg-amber-400/30 dark:text-amber-100"
          >
            {part.text}
          </mark>
        ) : (
          <span key={idx}>{part.text}</span>
        ),
      )}
    </p>
  );
}

export function BookmarkCard({
  bookmark,
  viewMode,
  selected,
  selectionActive,
  onToggleSelect,
  onOpenDetail,
  onVisit,
  onToggleFavorite,
  onSetStatus,
  onClickTag,
  onClickCategory,
  onDelete,
  onCopyUrl,
}: BookmarkCardProps) {
  const [imgBroken, setImgBroken] = useState(false);
  const [iconBroken, setIconBroken] = useState(false);
  const isEnriching = bookmark.ai_status === "pending" || bookmark.ai_status === "processing";
  const showCoverImage = Boolean(bookmark.image_url) && !imgBroken;
  const faviconSrc =
    !iconBroken && bookmark.favicon_url
      ? bookmark.favicon_url
      : faviconFallbackUrl(bookmark.domain);

  if (viewMode === "list") {
    return (
      <div
        onClick={() => onOpenDetail(bookmark)}
        className={`group relative flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition ${
          selected
            ? "border-indigo-500 bg-indigo-50/50 dark:border-indigo-500/70 dark:bg-indigo-500/10"
            : "border-zinc-200/80 bg-white hover:border-zinc-300 hover:shadow-xs dark:border-zinc-800/80 dark:bg-[#12151e] dark:hover:border-zinc-700"
        }`}
      >
        {/* Selection checkbox */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(bookmark.id);
          }}
          aria-label="Select bookmark"
          className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition ${
            selected
              ? "border-indigo-600 bg-indigo-600 text-white"
              : selectionActive
                ? "border-zinc-300 bg-white dark:border-zinc-600 dark:bg-zinc-900"
                : "border-zinc-300 bg-white opacity-0 group-hover:opacity-100 dark:border-zinc-600 dark:bg-zinc-900"
          }`}
        >
          {selected && <Check className="h-3 w-3 stroke-[3]" />}
        </button>

        {/* Favicon */}
        <img
          src={faviconSrc}
          alt=""
          onError={() => setIconBroken(true)}
          className="h-5 w-5 shrink-0 rounded object-contain"
        />

        {/* Main Text */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <a
              href={bookmark.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation();
                onVisit(bookmark);
              }}
              className="truncate text-sm font-medium text-zinc-900 hover:text-indigo-600 dark:text-zinc-100 dark:hover:text-indigo-400"
            >
              {bookmark.title}
            </a>
            <span className="hidden shrink-0 text-xs text-zinc-400 sm:inline dark:text-zinc-500">
              {bookmark.domain}
            </span>
            {bookmark.saved_count > 1 && (
              <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                ×{bookmark.saved_count}
              </span>
            )}
          </div>

          {isEnriching ? (
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-indigo-600 dark:text-indigo-400">
              <Sparkles className="h-3 w-3 animate-pulse" />
              AI is reading & summarizing this page…
            </div>
          ) : bookmark.summary ? (
            <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
              {bookmark.summary}
            </p>
          ) : null}

          {bookmark.snippet && <SnippetLine snippet={bookmark.snippet} />}
        </div>

        {/* Category + Tags */}
        <div className="hidden items-center gap-1.5 md:flex">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClickCategory(bookmark.category_id);
            }}
            className="flex items-center gap-1.5 rounded-full border border-zinc-200/80 bg-zinc-50 px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 transition hover:border-zinc-300 dark:border-zinc-700/80 dark:bg-zinc-800/80 dark:text-zinc-300"
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: bookmark.category_color }}
            />
            {bookmark.category_name}
          </button>
          {bookmark.tags.slice(0, 2).map((t) => (
            <button
              key={t}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClickTag(t);
              }}
              className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[11px] text-zinc-500 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700"
            >
              #{t}
            </button>
          ))}
        </div>

        {/* Meta & Actions */}
        <div className="flex shrink-0 items-center gap-1">
          <span className="hidden text-[11px] tabular-nums text-zinc-400 xl:inline">
            {formatRelativeDate(bookmark.created_at)}
          </span>
          <button
            type="button"
            title={bookmark.is_favorite ? "Unfavorite" : "Favorite"}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(bookmark);
            }}
            className={`rounded-lg p-1.5 transition ${
              bookmark.is_favorite
                ? "text-amber-500"
                : "text-zinc-400 opacity-0 group-hover:opacity-100 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${bookmark.is_favorite ? "fill-current" : ""}`} />
          </button>
          {bookmark.status === "inbox" && (
            <button
              type="button"
              title="Keep in Library"
              onClick={(e) => {
                e.stopPropagation();
                onSetStatus(bookmark, "saved");
              }}
              className="rounded-lg p-1.5 text-zinc-400 opacity-0 transition group-hover:opacity-100 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-400"
            >
              <BookmarkCheck className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            title={bookmark.status === "archived" ? "Move to Inbox" : "Archive"}
            onClick={(e) => {
              e.stopPropagation();
              onSetStatus(bookmark, bookmark.status === "archived" ? "inbox" : "archived");
            }}
            className="rounded-lg p-1.5 text-zinc-400 opacity-0 transition group-hover:opacity-100 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <Archive className="h-3.5 w-3.5" />
          </button>
          <a
            href={bookmark.url}
            target="_blank"
            rel="noopener noreferrer"
            title="Open link"
            onClick={(e) => {
              e.stopPropagation();
              onVisit(bookmark);
            }}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-indigo-600 dark:hover:bg-zinc-800 dark:hover:text-indigo-400"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    );
  }

  // Visual Grid Card
  return (
    <article
      onClick={() => onOpenDetail(bookmark)}
      className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border transition duration-150 ${
        selected
          ? "border-indigo-500 ring-2 ring-indigo-500/20 bg-white dark:bg-[#12151e]"
          : "border-zinc-200/80 bg-white hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-md hover:shadow-zinc-900/5 dark:border-zinc-800/80 dark:bg-[#12151e] dark:hover:border-zinc-700 dark:hover:shadow-black/30"
      }`}
    >
      {/* Cover Preview */}
      <div className="relative h-36 w-full overflow-hidden border-b border-zinc-100 bg-zinc-100 dark:border-zinc-800/70 dark:bg-zinc-900">
        {showCoverImage ? (
          <img
            src={bookmark.image_url}
            alt=""
            loading="lazy"
            onError={() => setImgBroken(true)}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div
            className={`flex h-full w-full flex-col items-center justify-center bg-gradient-to-br px-5 text-center ${domainGradient(
              bookmark.domain,
            )}`}
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/60 bg-white/80 shadow-xs backdrop-blur-sm dark:border-zinc-700/60 dark:bg-zinc-900/80">
              <img
                src={faviconSrc}
                alt=""
                onError={() => setIconBroken(true)}
                className="h-6 w-6 rounded object-contain"
              />
            </div>
            <span className="mt-2 max-w-full truncate text-xs font-medium text-zinc-600 dark:text-zinc-300">
              {bookmark.domain}
            </span>
          </div>
        )}

        {/* Top-left Checkbox */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(bookmark.id);
          }}
          aria-label="Select bookmark"
          className={`absolute top-2.5 left-2.5 flex h-5 w-5 items-center justify-center rounded-md border shadow-xs backdrop-blur-md transition ${
            selected
              ? "border-indigo-600 bg-indigo-600 text-white"
              : selectionActive
                ? "border-white/70 bg-white/90 text-transparent dark:border-zinc-600 dark:bg-zinc-900/90"
                : "border-white/70 bg-white/90 text-transparent opacity-0 group-hover:opacity-100 dark:border-zinc-600 dark:bg-zinc-900/90"
          }`}
        >
          <Check className="h-3.5 w-3.5 stroke-[3]" />
        </button>

        {/* Top-right Favorite & Open */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
          <button
            type="button"
            title={bookmark.is_favorite ? "Remove from Favorites" : "Add to Favorites"}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(bookmark);
            }}
            className={`flex h-7 w-7 items-center justify-center rounded-lg backdrop-blur-md transition ${
              bookmark.is_favorite
                ? "bg-amber-500/90 text-white shadow-xs"
                : "bg-white/85 text-zinc-600 opacity-0 group-hover:opacity-100 hover:bg-white dark:bg-zinc-900/85 dark:text-zinc-300"
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${bookmark.is_favorite ? "fill-current" : ""}`} />
          </button>
          <a
            href={bookmark.url}
            target="_blank"
            rel="noopener noreferrer"
            title="Open original page"
            onClick={(e) => {
              e.stopPropagation();
              onVisit(bookmark);
            }}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/85 text-zinc-700 opacity-0 backdrop-blur-md transition group-hover:opacity-100 hover:bg-white hover:text-indigo-600 dark:bg-zinc-900/85 dark:text-zinc-200 dark:hover:text-indigo-400"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* Bottom-left Category Pill */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClickCategory(bookmark.category_id);
          }}
          className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-medium text-zinc-800 shadow-xs backdrop-blur-md transition hover:bg-white dark:bg-zinc-900/90 dark:text-zinc-100"
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: bookmark.category_color }}
          />
          {bookmark.category_name}
        </button>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-4">
        {/* Domain & Meta Row */}
        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
          <span className="flex min-w-0 items-center gap-1.5">
            <img
              src={faviconSrc}
              alt=""
              onError={() => setIconBroken(true)}
              className="h-3.5 w-3.5 shrink-0 rounded-xs object-contain"
            />
            <span className="truncate font-medium text-zinc-500 dark:text-zinc-400">
              {bookmark.domain}
            </span>
          </span>
          <div className="flex shrink-0 items-center gap-2 tabular-nums">
            {bookmark.reading_time_min && (
              <span className="flex items-center gap-0.5">
                <Clock className="h-3 w-3" />
                {bookmark.reading_time_min}m
              </span>
            )}
            <span>{formatRelativeDate(bookmark.created_at)}</span>
          </div>
        </div>

        {/* Title */}
        <h3 className="mt-1.5 line-clamp-2 text-[15px] leading-snug font-semibold text-zinc-900 group-hover:text-indigo-600 dark:text-zinc-100 dark:group-hover:text-indigo-400">
          {bookmark.title}
        </h3>

        {/* AI Summary / Enriching Shimmer */}
        <div className="mt-2 flex-1">
          {isEnriching ? (
            <div className="flex items-center gap-1.5 rounded-lg bg-indigo-50/80 px-2.5 py-1.5 text-xs text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              <Sparkles className="h-3.5 w-3.5 shrink-0 animate-pulse" />
              AI is categorizing & summarizing…
            </div>
          ) : bookmark.summary ? (
            <p className="line-clamp-3 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              {bookmark.summary}
            </p>
          ) : (
            <p className="text-xs italic text-zinc-400 dark:text-zinc-500">No description yet.</p>
          )}

          {bookmark.snippet && <SnippetLine snippet={bookmark.snippet} />}
        </div>

        {/* Tags & Quick Footer Actions */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-zinc-100 pt-2.5 dark:border-zinc-800/70">
          <div className="flex min-w-0 flex-wrap gap-1">
            {bookmark.tags.slice(0, 3).map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClickTag(tag);
                }}
                className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 transition hover:bg-indigo-50 hover:text-indigo-700 dark:bg-zinc-800/90 dark:text-zinc-400 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
              >
                #{tag}
              </button>
            ))}
          </div>

          <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
            {bookmark.status === "inbox" && (
              <button
                type="button"
                title="Keep in Library"
                onClick={(e) => {
                  e.stopPropagation();
                  onSetStatus(bookmark, "saved");
                }}
                className="rounded-md p-1 text-zinc-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-400"
              >
                <BookmarkCheck className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              title="Copy URL"
              onClick={(e) => {
                e.stopPropagation();
                onCopyUrl(bookmark.url);
              }}
              className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title={bookmark.status === "archived" ? "Move to Inbox" : "Archive"}
              onClick={(e) => {
                e.stopPropagation();
                onSetStatus(bookmark, bookmark.status === "archived" ? "inbox" : "archived");
              }}
              className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <Archive className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Delete"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(bookmark);
              }}
              className="rounded-md p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
