import { ArrowRight, ExternalLink, Layers, Trash2 } from "lucide-react";
import { api } from "../api";
import type { TabSession } from "../types";
import { formatRelativeDate } from "../utils";

interface SessionsViewProps {
  sessions: TabSession[];
  onOpenSession: (session: TabSession) => void;
  onDeleteSession: (sessionId: number) => void;
  onToast: (msg: string) => void;
}

export function SessionsView({
  sessions,
  onOpenSession,
  onDeleteSession,
  onToast,
}: SessionsViewProps) {
  const reopenAll = async (session: TabSession) => {
    const res = await api.listBookmarks({ session_id: session.id, limit: 50 });
    if (res.items.length === 0) {
      onToast("No tabs left in this session.");
      return;
    }
    for (const bm of res.items) {
      window.open(bm.url, "_blank", "noopener,noreferrer");
    }
    onToast(`Opened ${res.items.length} tab${res.items.length === 1 ? "" : "s"} in browser.`);
  };

  if (sessions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-white/60 px-6 py-16 text-center dark:border-zinc-800 dark:bg-zinc-900/30">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
          <Layers className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
          No tab sessions stashed yet
        </h3>
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          Use the Chrome Extension’s <strong>“Stash All Open Tabs”</strong> button or{" "}
          <strong>Bulk Stash URLs</strong> to dump an entire browser window into a clean session you
          can search or reopen anytime.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {sessions.map((session) => (
        <div
          key={session.id}
          className="group flex flex-col justify-between rounded-2xl border border-zinc-200/80 bg-white p-5 transition hover:border-zinc-300 hover:shadow-md dark:border-zinc-800/80 dark:bg-[#12151e] dark:hover:border-zinc-700"
        >
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                  <Layers className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {session.name}
                  </h3>
                  <div className="text-[11px] text-zinc-400">
                    {session.tab_count} tab{session.tab_count === 1 ? "" : "s"} ·{" "}
                    {formatRelativeDate(session.created_at)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                title="Delete session label (keeps bookmarks)"
                onClick={() => onDeleteSession(session.id)}
                className="rounded-lg p-1.5 text-zinc-400 opacity-0 transition group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {session.bookmarks_preview.length > 0 && (
              <ul className="mt-3.5 space-y-1.5 border-t border-zinc-100 pt-3 dark:border-zinc-800/70">
                {session.bookmarks_preview.map((title, idx) => (
                  <li
                    key={idx}
                    className="truncate text-xs text-zinc-600 dark:text-zinc-400"
                  >
                    • {title}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800/70">
            <button
              type="button"
              onClick={() => void reopenAll(session)}
              className="flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Reopen All
            </button>
            <button
              type="button"
              onClick={() => onOpenSession(session)}
              className="flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
            >
              View Tabs
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
