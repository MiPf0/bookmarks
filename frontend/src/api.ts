import type {
  BatchCreateResponse,
  Bookmark,
  BookmarkDetail,
  BookmarkListResponse,
  BookmarkStatus,
  Category,
  ImportHtmlResponse,
  SortOption,
  Stats,
  TabSession,
} from "./types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { detail?: string };
      if (err.detail) detail = err.detail;
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export interface ListBookmarksParams {
  q?: string;
  status?: BookmarkStatus;
  category_id?: number;
  tag?: string;
  domain?: string;
  session_id?: number;
  favorite?: boolean;
  sort?: SortOption;
  limit?: number;
  offset?: number;
}

export const api = {
  getStats(): Promise<Stats> {
    return request<Stats>("/api/stats");
  },

  listBookmarks(params: ListBookmarksParams): Promise<BookmarkListResponse> {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.status) qs.set("status", params.status);
    if (params.category_id !== undefined) qs.set("category_id", String(params.category_id));
    if (params.tag) qs.set("tag", params.tag);
    if (params.domain) qs.set("domain", params.domain);
    if (params.session_id !== undefined) qs.set("session_id", String(params.session_id));
    if (params.favorite) qs.set("favorite", "true");
    if (params.sort) qs.set("sort", params.sort);
    if (params.limit !== undefined) qs.set("limit", String(params.limit));
    if (params.offset !== undefined) qs.set("offset", String(params.offset));
    return request<BookmarkListResponse>(`/api/bookmarks?${qs.toString()}`);
  },

  getBookmark(id: number): Promise<BookmarkDetail> {
    return request<BookmarkDetail>(`/api/bookmarks/${id}`);
  },

  createBookmark(payload: {
    url: string;
    title?: string;
    notes?: string;
    category_id?: number | null;
    tags?: string[];
    status?: BookmarkStatus;
    auto_enrich?: boolean;
  }): Promise<{ bookmark: Bookmark; already_existed: boolean }> {
    return request("/api/bookmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  createBatch(payload: {
    tabs: Array<{ url: string; title?: string }>;
    session_name?: string;
    source?: string;
    category_id?: number | null;
    notes?: string;
    status?: BookmarkStatus;
    auto_enrich?: boolean;
  }): Promise<BatchCreateResponse> {
    return request<BatchCreateResponse>("/api/bookmarks/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  updateBookmark(
    id: number,
    payload: {
      title?: string;
      summary?: string;
      notes?: string;
      category_id?: number | null;
      status?: BookmarkStatus;
      is_favorite?: boolean;
      tags?: string[];
    },
  ): Promise<Bookmark> {
    return request<Bookmark>(`/api/bookmarks/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  deleteBookmark(id: number): Promise<void> {
    return request<void>(`/api/bookmarks/${id}`, { method: "DELETE" });
  },

  recordVisit(id: number): Promise<Bookmark> {
    return request<Bookmark>(`/api/bookmarks/${id}/visit`, { method: "POST" });
  },

  enrichBookmark(id: number): Promise<Bookmark> {
    return request<Bookmark>(`/api/bookmarks/${id}/enrich`, { method: "POST" });
  },

  enrichPending(): Promise<{ queued: number; total_pending: number }> {
    return request("/api/enrich/pending?include_failed=true", { method: "POST" });
  },

  bulkAction(payload: {
    ids: number[];
    action: "set_status" | "set_category" | "add_tag" | "favorite" | "unfavorite" | "delete" | "enrich";
    status?: BookmarkStatus;
    category_id?: number;
    tag?: string;
  }): Promise<{ affected: number }> {
    return request("/api/bookmarks/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  createCategory(payload: {
    name: string;
    icon: string;
    color: string;
    description?: string;
  }): Promise<Category> {
    return request<Category>("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  deleteCategory(id: number): Promise<void> {
    return request<void>(`/api/categories/${id}`, { method: "DELETE" });
  },

  listSessions(): Promise<TabSession[]> {
    return request<TabSession[]>("/api/sessions");
  },

  deleteSession(id: number): Promise<void> {
    return request<void>(`/api/sessions/${id}`, { method: "DELETE" });
  },

  async importChromeHtml(file: File, autoEnrich: boolean): Promise<ImportHtmlResponse> {
    const form = new FormData();
    form.append("file", file);
    form.append("auto_enrich", autoEnrich ? "true" : "false");
    return request<ImportHtmlResponse>("/api/import/chrome-html", {
      method: "POST",
      body: form,
    });
  },
};
