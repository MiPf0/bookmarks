import {
  Archive,
  BookmarkCheck,
  Bookmark as BookmarkIcon,
  Chrome,
  Download,
  Inbox,
  Layers,
  Moon,
  Plus,
  Sparkles,
  Star,
  Sun,
  X,
} from "lucide-react";
import type { NavSection, Stats } from "../types";
import { getCategoryIcon } from "../utils";

interface SidebarProps {
  stats: Stats | null;
  section: NavSection;
  selectedCategoryId: number | null;
  selectedTag: string | null;
  darkMode: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onToggleDark: () => void;
  onSelectSection: (section: NavSection) => void;
  onSelectCategory: (categoryId: number | null) => void;
  onSelectTag: (tag: string | null) => void;
  onOpenNewCategory: () => void;
  onOpenExtension: () => void;
  onOpenImportExport: () => void;
  onEnrichPending: () => void;
}

export function Sidebar({
  stats,
  section,
  selectedCategoryId,
  selectedTag,
  darkMode,
  mobileOpen,
  onCloseMobile,
  onToggleDark,
  onSelectSection,
  onSelectCategory,
  onSelectTag,
  onOpenNewCategory,
  onOpenExtension,
  onOpenImportExport,
  onEnrichPending,
}: SidebarProps) {
  const navItems: Array<{
    key: NavSection;
    label: string;
    icon: typeof Inbox;
    count: number | undefined;
  }> = [
    { key: "inbox", label: "Inbox", icon: Inbox, count: stats?.inbox },
    { key: "all", label: "All Bookmarks", icon: BookmarkIcon, count: stats?.total },
    { key: "saved", label: "Library", icon: BookmarkCheck, count: stats?.saved },
    { key: "favorites", label: "Favorites", icon: Star, count: stats?.favorites },
    { key: "sessions", label: "Tab Sessions", icon: Layers, count: stats?.sessions },
    { key: "archived", label: "Archived", icon: Archive, count: stats?.archived },
  ];

  const isNavActive = (key: NavSection) =>
    section === key && selectedCategoryId === null && selectedTag === null;

  const content = (
    <aside className="flex h-full w-64 flex-col border-r border-zinc-200/80 bg-white dark:border-zinc-800/80 dark:bg-[#0f1219]">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 py-4">
        <button
          type="button"
          onClick={() => {
            onSelectCategory(null);
            onSelectTag(null);
            onSelectSection("inbox");
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white shadow-sm shadow-indigo-500/25">
            <BookmarkIcon className="h-4 w-4 fill-current" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              TabVault
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              AI Bookmark Vault
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleDark}
            title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 lg:hidden dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Navigation */}
      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {/* Primary Views */}
        <nav className="space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.key);
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onSelectCategory(null);
                  onSelectTag(null);
                  onSelectSection(item.key);
                  onCloseMobile();
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                    : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800/70"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 ${
                      active
                        ? "text-indigo-600 dark:text-indigo-400"
                        : "text-zinc-400 dark:text-zinc-500"
                    }`}
                  />
                  {item.label}
                </span>
                {item.count !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                      active
                        ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200"
                        : "text-zinc-400 dark:text-zinc-500"
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Categories */}
        <div className="mt-6">
          <div className="mb-1.5 flex items-center justify-between px-2.5">
            <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
              Categories
            </span>
            <button
              type="button"
              onClick={onOpenNewCategory}
              title="New category"
              className="rounded p-0.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-0.5">
            {(stats?.categories ?? []).map((cat) => {
              const Icon = getCategoryIcon(cat.icon);
              const active = selectedCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    onSelectTag(null);
                    onSelectSection("all");
                    onSelectCategory(active ? null : cat.id);
                    onCloseMobile();
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] transition ${
                    active
                      ? "bg-zinc-100 font-medium text-zinc-900 dark:bg-zinc-800 dark:text-zinc-50"
                      : "text-zinc-600 hover:bg-zinc-100/80 dark:text-zinc-400 dark:hover:bg-zinc-800/50"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: cat.color }} />
                    <span className="truncate">{cat.name}</span>
                  </span>
                  {cat.bookmark_count > 0 && (
                    <span className="ml-2 text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                      {cat.bookmark_count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Top Tags */}
        {stats && stats.top_tags.length > 0 && (
          <div className="mt-6">
            <div className="mb-2 px-2.5 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
              Top Tags
            </div>
            <div className="flex flex-wrap gap-1.5 px-2">
              {stats.top_tags.slice(0, 18).map((tag) => {
                const active = selectedTag === tag.name;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => {
                      onSelectCategory(null);
                      onSelectSection("all");
                      onSelectTag(active ? null : tag.name);
                      onCloseMobile();
                    }}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      active
                        ? "bg-indigo-600 text-white"
                        : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800/80 dark:text-zinc-300 dark:hover:bg-zinc-700"
                    }`}
                  >
                    #{tag.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer: AI Status & Utilities */}
      <div className="border-t border-zinc-200/80 p-3 space-y-2 dark:border-zinc-800/80">
        {/* AI Status Pill */}
        <div className="rounded-lg border border-zinc-200/80 bg-stone-50/80 px-2.5 py-2 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
              <Sparkles
                className={`h-3.5 w-3.5 ${
                  (stats?.pending_ai ?? 0) > 0
                    ? "animate-pulse text-indigo-500"
                    : "text-emerald-500"
                }`}
              />
              {(stats?.pending_ai ?? 0) > 0
                ? `AI enriching (${stats?.pending_ai})…`
                : stats && stats.ai_providers.length > 0
                  ? `AI: ${stats.ai_providers.join(" · ")}`
                  : "AI: Heuristic mode"}
            </span>
            {stats && (stats.pending_ai > 0 || stats.failed_ai > 0) && (
              <button
                type="button"
                onClick={onEnrichPending}
                className="text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Retry
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              onOpenExtension();
              onCloseMobile();
            }}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Chrome className="h-3.5 w-3.5 text-indigo-500" />
            Extension
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenImportExport();
              onCloseMobile();
            }}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Download className="h-3.5 w-3.5 text-zinc-500" />
            Import
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <div className="hidden lg:block lg:shrink-0">{content}</div>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-50 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
