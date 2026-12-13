import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  BookmarkCheck,
  Chrome,
  Inbox,
  LayoutGrid,
  List,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { api, type ListBookmarksParams } from "./api";
import { BookmarkCard } from "./components/BookmarkCard";
import { BookmarkDrawer } from "./components/BookmarkDrawer";
import {
  AddBookmarkModal,
  ExtensionModal,
  ImportExportModal,
  NewCategoryModal,
} from "./components/Modals";
import { SessionsView } from "./components/SessionsView";
import { Sidebar } from "./components/Sidebar";
import type {
  Bookmark,
  BookmarkStatus,
  NavSection,
  SortOption,
  Stats,
  TabSession,
  ViewMode,
} from "./types";

function getInitialDarkMode(): boolean {
  const saved = localStorage.getItem("tabvault_theme");
  if (saved === "dark") return true;
  if (saved === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function getInitialViewMode(): ViewMode {
  const saved = localStorage.getItem("tabvault_view");
  return saved === "list" ? "list" : "grid";
}

export function App() {
  const [darkMode, setDarkMode] = useState<boolean>(getInitialDarkMode);
  const [viewMode, setViewMode] = useState<ViewMode>(getInitialViewMode);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [section, setSection] = useState<NavSection>("inbox");
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedDomain, setSelectedDomain] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<TabSession | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [sort, setSort] = useState<SortOption>("newest");

  const [stats, setStats] = useState<Stats | null>(null);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [totalBookmarks, setTotalBookmarks] = useState(0);
  const [sessions, setSessions] = useState<TabSession[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [activeBookmarkId, setActiveBookmarkId] = useState<number | null>(null);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [extensionModalOpen, setExtensionModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [newCategoryModalOpen, setNewCategoryModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    localStorage.setItem("tabvault_theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  useEffect(() => {
    localStorage.setItem("tabvault_view", viewMode);
  }, [viewMode]);

  // Debounce search query
  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQuery(searchInput.trim()), 180);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  // Global keyboard shortcuts (Cmd+K, /, N, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }
      if (!inInput && e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (!inInput && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setAddModalOpen(true);
        return;
      }
      if (e.key === "Escape") {
        if (activeBookmarkId !== null) setActiveBookmarkId(null);
        else if (addModalOpen) setAddModalOpen(false);
        else if (extensionModalOpen) setExtensionModalOpen(false);
        else if (importModalOpen) setImportModalOpen(false);
        else if (newCategoryModalOpen) setNewCategoryModalOpen(false);
        else if (selectedIds.size > 0) setSelectedIds(new Set());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeBookmarkId,
    addModalOpen,
    extensionModalOpen,
    importModalOpen,
    newCategoryModalOpen,
    selectedIds.size,
  ]);

  const queryParams = useMemo<ListBookmarksParams>(() => {
    const params: ListBookmarksParams = {
      q: debouncedQuery || undefined,
      sort,
      limit: 100,
    };
    if (selectedSession) {
      params.session_id = selectedSession.id;
    } else if (selectedCategoryId !== null) {
      params.category_id = selectedCategoryId;
    } else if (selectedTag) {
      params.tag = selectedTag;
    } else if (selectedDomain) {
      params.domain = selectedDomain;
    } else {
      if (section === "inbox") params.status = "inbox";
      else if (section === "saved") params.status = "saved";
      else if (section === "archived") params.status = "archived";
      else if (section === "favorites") params.favorite = true;
    }
    return params;
  }, [debouncedQuery, section, selectedCategoryId, selectedDomain, selectedSession, selectedTag, sort]);

  const refreshData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [statsRes, listRes, sessionsRes] = await Promise.all([
          api.getStats(),
          section === "sessions" && !selectedSession && !debouncedQuery
            ? Promise.resolve({ items: [], total: 0, limit: 100, offset: 0 })
            : api.listBookmarks(queryParams),
          section === "sessions" ? api.listSessions() : Promise.resolve(null),
        ]);
        setStats(statsRes);
        setBookmarks(listRes.items);
        setTotalBookmarks(listRes.total);
        if (sessionsRes) setSessions(sessionsRes);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [debouncedQuery, queryParams, section, selectedSession],
  );

  useEffect(() => {
    void refreshData(false);
  }, [refreshData]);

  // Live auto-polling while AI is actively enriching bookmarks
  const hasActiveAI =
    (stats?.pending_ai ?? 0) > 0 ||
    bookmarks.some((b) => b.ai_status === "pending" || b.ai_status === "processing");

  useEffect(() => {
    if (!hasActiveAI) return;
    const timer = window.setInterval(() => {
      void refreshData(true);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [hasActiveAI, refreshData]);

  // Switch cleanly away from Inbox if user has 0 inbox items on first visit? No, keep Inbox explicit!

  const clearAllFilters = () => {
    setSelectedCategoryId(null);
    setSelectedTag(null);
    setSelectedDomain(null);
    setSelectedSession(null);
    setSearchInput("");
    setDebouncedQuery("");
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleFavorite = async (bm: Bookmark) => {
    const updated = await api.updateBookmark(bm.id, { is_favorite: !bm.is_favorite });
    setBookmarks((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
    void refreshData(true);
  };

  const handleSetStatus = async (bm: Bookmark, status: BookmarkStatus) => {
    await api.updateBookmark(bm.id, { status });
    showToast(
      status === "saved"
        ? "Moved to Library"
        : status === "archived"
          ? "Archived bookmark"
          : "Moved to Inbox",
    );
    void refreshData(true);
  };

  const handleDelete = async (bm: Bookmark) => {
    await api.deleteBookmark(bm.id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(bm.id);
      return next;
    });
    showToast("Bookmark deleted");
    void refreshData(true);
  };

  const handleVisit = (bm: Bookmark) => {
    void api.recordVisit(bm.id);
  };

  const handleCopyUrl = async (url: string) => {
    await navigator.clipboard.writeText(url);
    showToast("Link copied to clipboard");
  };

  const handleBulk = async (
    action: "set_status" | "set_category" | "favorite" | "delete" | "enrich",
    extra?: { status?: BookmarkStatus; category_id?: number },
  ) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    await api.bulkAction({ ids, action, ...extra });
    setSelectedIds(new Set());
    showToast(`Updated ${ids.length} bookmark${ids.length === 1 ? "" : "s"}`);
    void refreshData(true);
  };

  const handleEnrichPending = async () => {
    const res = await api.enrichPending();
    showToast(
      res.queued > 0
        ? `Queued ${res.queued} bookmark${res.queued === 1 ? "" : "s"} for AI enrichment`
        : "Everything is already enriched!",
    );
    void refreshData(true);
  };

  const activeCategory = useMemo(
    () => stats?.categories.find((c) => c.id === selectedCategoryId) ?? null,
    [selectedCategoryId, stats?.categories],
  );

  const pageHeading = useMemo(() => {
    if (debouncedQuery) return `Search: “${debouncedQuery}”`;
    if (selectedSession) return selectedSession.name;
    if (activeCategory) return activeCategory.name;
    if (selectedTag) return `#${selectedTag}`;
    if (selectedDomain) return selectedDomain;
    switch (section) {
      case "inbox":
        return "Inbox";
      case "all":
        return "All Bookmarks";
      case "saved":
        return "Library";
      case "favorites":
        return "Favorites";
      case "sessions":
        return "Tab Sessions";
      case "archived":
        return "Archived";
    }
  }, [activeCategory, debouncedQuery, section, selectedDomain, selectedSession, selectedTag]);

  const showingSessionsGrid =
    section === "sessions" && !selectedSession && !debouncedQuery && !selectedCategoryId && !selectedTag;

  return (
    <div className="flex h-screen overflow-hidden bg-stone-50 text-zinc-900 dark:bg-[#0b0d12] dark:text-zinc-100">
      {/* Sidebar */}
      <Sidebar
        stats={stats}
        section={section}
        selectedCategoryId={selectedCategoryId}
        selectedTag={selectedTag}
        darkMode={darkMode}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onToggleDark={() => setDarkMode((d) => !d)}
        onSelectSection={(sec) => {
          setSelectedSession(null);
          setSelectedDomain(null);
          setSection(sec);
          setSelectedIds(new Set());
        }}
        onSelectCategory={(cid) => {
          setSelectedSession(null);
          setSelectedDomain(null);
          setSelectedCategoryId(cid);
          setSelectedIds(new Set());
        }}
        onSelectTag={(t) => {
          setSelectedSession(null);
          setSelectedDomain(null);
          setSelectedTag(t);
          setSelectedIds(new Set());
        }}
        onOpenNewCategory={() => setNewCategoryModalOpen(true)}
        onOpenExtension={() => setExtensionModalOpen(true)}
        onOpenImportExport={() => setImportModalOpen(true)}
        onEnrichPending={() => void handleEnrichPending()}
      />

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Sticky Top Command Bar */}
        <header className="z-20 flex shrink-0 items-center gap-3 border-b border-zinc-200/80 bg-white/85 px-4 py-3 backdrop-blur-md sm:px-6 dark:border-zinc-800/80 dark:bg-[#0f1219]/85">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 lg:hidden dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <Menu className="h-5 w-5" />
          </button>

          {/* Search Input */}
          <div className="relative flex-1 max-w-2xl">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              ref={searchRef}
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search titles, AI summaries, tags, domains, or full page text…"
              className="w-full rounded-xl border border-zinc-200/90 bg-stone-50/80 py-2 pr-16 pl-10 text-sm text-zinc-900 placeholder-zinc-400 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:border-indigo-500 dark:focus:bg-zinc-900"
            />
            {searchInput ? (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                className="absolute top-1/2 right-3 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 dark:hover:bg-zinc-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 sm:inline-block dark:border-zinc-700 dark:bg-zinc-800">
                ⌘K
              </kbd>
            )}
          </div>

          {/* Right Action Controls */}
          <div className="flex shrink-0 items-center gap-2">
            {/* View Mode Switcher */}
            {!showingSessionsGrid && (
              <div className="hidden items-center rounded-xl border border-zinc-200/90 bg-stone-50 p-0.5 sm:flex dark:border-zinc-800 dark:bg-zinc-900">
                <button
                  type="button"
                  title="Card Grid"
                  onClick={() => setViewMode("grid")}
                  className={`rounded-lg p-1.5 transition ${
                    viewMode === "grid"
                      ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100"
                      : "text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Compact List"
                  onClick={() => setViewMode("list")}
                  className={`rounded-lg p-1.5 transition ${
                    viewMode === "list"
                      ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100"
                      : "text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                  }`}
                >
                  <List className="h-4 w-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Add URL</span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="mx-auto max-w-7xl">
            {/* Section Title & Controls Row */}
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                    {pageHeading}
                  </h1>
                  {!showingSessionsGrid && (
                    <span className="rounded-full bg-zinc-200/70 px-2 py-0.5 text-xs font-medium tabular-nums text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                      {totalBookmarks}
                    </span>
                  )}
                  {hasActiveAI && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                      <Sparkles className="h-3 w-3 animate-pulse" />
                      AI working…
                    </span>
                  )}
                </div>

                {/* Active filter pills */}
                {(selectedCategoryId !== null ||
                  selectedTag ||
                  selectedDomain ||
                  selectedSession ||
                  debouncedQuery) && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {selectedSession && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                        Session: {selectedSession.name}
                        <button type="button" onClick={() => setSelectedSession(null)}>
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    )}
                    {activeCategory && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-zinc-200/80 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                        {activeCategory.name}
                        <button type="button" onClick={() => setSelectedCategoryId(null)}>
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    )}
                    {selectedTag && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                        #{selectedTag}
                        <button type="button" onClick={() => setSelectedTag(null)}>
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    )}
                    {selectedDomain && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-zinc-200/80 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                        {selectedDomain}
                        <button type="button" onClick={() => setSelectedDomain(null)}>
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      Clear filters
                    </button>
                  </div>
                )}
              </div>

              {!showingSessionsGrid && (
                <div className="flex items-center gap-2">
                  {bookmarks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedIds.size === bookmarks.length) {
                          setSelectedIds(new Set());
                        } else {
                          setSelectedIds(new Set(bookmarks.map((b) => b.id)));
                        }
                      }}
                      className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      {selectedIds.size === bookmarks.length && bookmarks.length > 0
                        ? "Deselect All"
                        : "Select All"}
                    </button>
                  )}

                  <select
                    value={sort}
                    onChange={(e) => setSort(e.target.value as SortOption)}
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 outline-none focus:border-indigo-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                  >
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                    <option value="most_visited">Most visited</option>
                    <option value="title">Title A–Z</option>
                  </select>
                </div>
              )}
            </div>

            {/* Content Area */}
            {showingSessionsGrid ? (
              <SessionsView
                sessions={sessions}
                onOpenSession={(sess) => setSelectedSession(sess)}
                onDeleteSession={async (sid) => {
                  await api.deleteSession(sid);
                  showToast("Session removed (bookmarks kept)");
                  void refreshData(true);
                }}
                onToast={showToast}
              />
            ) : loading ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-64 animate-pulse rounded-2xl border border-zinc-200/70 bg-white dark:border-zinc-800/70 dark:bg-zinc-900/50"
                  />
                ))}
              </div>
            ) : bookmarks.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-white/70 px-6 py-20 text-center dark:border-zinc-800 dark:bg-zinc-900/30">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                  <Inbox className="h-7 w-7" />
                </div>
                <h2 className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  {debouncedQuery
                    ? `No matches for “${debouncedQuery}”`
                    : section === "inbox"
                      ? "Your Inbox is spotless"
                      : "Nothing here yet"}
                </h2>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {debouncedQuery
                    ? "Try a broader keyword, tag, or domain — TabVault searches titles, AI summaries, notes, and extracted article text."
                    : "Stash open Chrome tabs with the 1-click extension or paste any URLs here. AI automatically categorizes and summarizes them for effortless recall."}
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAddModalOpen(true)}
                    className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
                  >
                    <Plus className="h-4 w-4" />
                    Add URL(s)
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtensionModalOpen(true)}
                    className="flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <Chrome className="h-4 w-4 text-indigo-500" />
                    Get Chrome Extension
                  </button>
                </div>
              </div>
            ) : viewMode === "grid" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {bookmarks.map((bm) => (
                  <BookmarkCard
                    key={bm.id}
                    bookmark={bm}
                    viewMode="grid"
                    selected={selectedIds.has(bm.id)}
                    selectionActive={selectedIds.size > 0}
                    onToggleSelect={toggleSelect}
                    onOpenDetail={(b) => setActiveBookmarkId(b.id)}
                    onVisit={handleVisit}
                    onToggleFavorite={(b) => void handleToggleFavorite(b)}
                    onSetStatus={(b, s) => void handleSetStatus(b, s)}
                    onClickTag={(t) => {
                      setSelectedCategoryId(null);
                      setSelectedSession(null);
                      setSelectedTag(t);
                    }}
                    onClickCategory={(cid) => {
                      setSelectedTag(null);
                      setSelectedSession(null);
                      setSelectedCategoryId(cid);
                    }}
                    onDelete={(b) => void handleDelete(b)}
                    onCopyUrl={(u) => void handleCopyUrl(u)}
                  />
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {bookmarks.map((bm) => (
                  <BookmarkCard
                    key={bm.id}
                    bookmark={bm}
                    viewMode="list"
                    selected={selectedIds.has(bm.id)}
                    selectionActive={selectedIds.size > 0}
                    onToggleSelect={toggleSelect}
                    onOpenDetail={(b) => setActiveBookmarkId(b.id)}
                    onVisit={handleVisit}
                    onToggleFavorite={(b) => void handleToggleFavorite(b)}
                    onSetStatus={(b, s) => void handleSetStatus(b, s)}
                    onClickTag={(t) => {
                      setSelectedCategoryId(null);
                      setSelectedSession(null);
                      setSelectedTag(t);
                    }}
                    onClickCategory={(cid) => {
                      setSelectedTag(null);
                      setSelectedSession(null);
                      setSelectedCategoryId(cid);
                    }}
                    onDelete={(b) => void handleDelete(b)}
                    onCopyUrl={(u) => void handleCopyUrl(u)}
                  />
                ))}
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Floating Bulk Selection Bar */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border border-zinc-700/80 bg-zinc-900/95 px-4 py-2.5 text-xs text-white shadow-2xl backdrop-blur-md dark:border-zinc-700 dark:bg-zinc-800/95">
          <span className="font-semibold tabular-nums">{selectedIds.size} selected</span>
          <span className="h-4 w-px bg-zinc-700" />

          <select
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                void handleBulk("set_category", { category_id: Number(e.target.value) });
                e.target.value = "";
              }
            }}
            className="rounded-lg bg-zinc-800 px-2.5 py-1 text-xs text-zinc-100 outline-none dark:bg-zinc-900"
          >
            <option value="" disabled>
              Move category…
            </option>
            {(stats?.categories ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void handleBulk("set_status", { status: "saved" })}
            className="flex items-center gap-1 rounded-lg px-2.5 py-1 hover:bg-zinc-800"
          >
            <BookmarkCheck className="h-3.5 w-3.5 text-emerald-400" />
            Keep
          </button>
          <button
            type="button"
            onClick={() => void handleBulk("set_status", { status: "archived" })}
            className="flex items-center gap-1 rounded-lg px-2.5 py-1 hover:bg-zinc-800"
          >
            <Archive className="h-3.5 w-3.5 text-zinc-300" />
            Archive
          </button>
          <button
            type="button"
            onClick={() => void handleBulk("favorite")}
            className="flex items-center gap-1 rounded-lg px-2.5 py-1 hover:bg-zinc-800"
          >
            <Star className="h-3.5 w-3.5 text-amber-400" />
            Favorite
          </button>
          <button
            type="button"
            onClick={() => void handleBulk("enrich")}
            className="flex items-center gap-1 rounded-lg px-2.5 py-1 hover:bg-zinc-800"
          >
            <RefreshCw className="h-3.5 w-3.5 text-indigo-400" />
            Re-run AI
          </button>
          <button
            type="button"
            onClick={() => void handleBulk("delete")}
            className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-rose-400 hover:bg-rose-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Slide-Over Detail & Reader Drawer */}
      <BookmarkDrawer
        bookmarkId={activeBookmarkId}
        categories={stats?.categories ?? []}
        onClose={() => setActiveBookmarkId(null)}
        onUpdated={(updated) => {
          setBookmarks((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
          void refreshData(true);
          showToast("Saved changes");
        }}
        onDeleted={(id) => {
          setBookmarks((prev) => prev.filter((x) => x.id !== id));
          void refreshData(true);
          showToast("Bookmark deleted");
        }}
        onCopyUrl={(u) => void handleCopyUrl(u)}
      />

      {/* Modals */}
      <AddBookmarkModal
        open={addModalOpen}
        categories={stats?.categories ?? []}
        onClose={() => setAddModalOpen(false)}
        onAdded={(msg) => {
          showToast(msg);
          void refreshData(true);
        }}
      />

      <ExtensionModal open={extensionModalOpen} onClose={() => setExtensionModalOpen(false)} />

      <ImportExportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImported={(msg) => {
          showToast(msg);
          void refreshData(true);
        }}
      />

      <NewCategoryModal
        open={newCategoryModalOpen}
        onClose={() => setNewCategoryModalOpen(false)}
        onCreated={() => {
          showToast("Category created");
          void refreshData(true);
        }}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed right-5 bottom-5 z-50 rounded-xl border border-zinc-700/70 bg-zinc-900 px-4 py-2.5 text-xs font-medium text-white shadow-xl dark:bg-zinc-800">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
