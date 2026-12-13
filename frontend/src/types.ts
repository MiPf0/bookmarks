export type BookmarkStatus = "inbox" | "saved" | "archived";
export type AIStatus = "pending" | "processing" | "done" | "failed";
export type SortOption = "newest" | "oldest" | "most_visited" | "title" | "relevance";
export type ViewMode = "grid" | "list";
export type NavSection = "inbox" | "all" | "saved" | "favorites" | "sessions" | "archived";

export interface Category {
  id: number;
  name: string;
  slug: string;
  icon: string;
  color: string;
  description: string;
  sort_order: number;
  bookmark_count: number;
}

export interface TagItem {
  id: number;
  name: string;
  bookmark_count: number;
}

export interface TabSession {
  id: number;
  name: string;
  source: string;
  tab_count: number;
  created_at: string;
  bookmarks_preview: string[];
}

export interface Bookmark {
  id: number;
  url: string;
  normalized_url: string;
  domain: string;
  title: string;
  summary: string;
  notes: string;
  category_id: number | null;
  category_name: string;
  category_color: string;
  category_icon: string;
  status: BookmarkStatus;
  is_favorite: boolean;
  favicon_url: string;
  image_url: string;
  reading_time_min: number | null;
  language: string;
  ai_status: AIStatus;
  ai_error: string;
  ai_model: string;
  session_id: number | null;
  session_name: string | null;
  saved_count: number;
  visit_count: number;
  last_visited_at: string | null;
  created_at: string;
  updated_at: string;
  tags: string[];
  snippet: string | null;
  has_content: boolean;
}

export interface BookmarkDetail extends Bookmark {
  content_text: string;
}

export interface BookmarkListResponse {
  items: Bookmark[];
  total: number;
  limit: number;
  offset: number;
}

export interface Stats {
  total: number;
  inbox: number;
  saved: number;
  archived: number;
  favorites: number;
  pending_ai: number;
  failed_ai: number;
  sessions: number;
  categories: Category[];
  top_tags: TagItem[];
  top_domains: Array<{ domain: string; count: number }>;
  ai_providers: string[];
  llm_mode: string;
}

export interface BatchCreateResponse {
  session: TabSession | null;
  created_count: number;
  duplicate_count: number;
  skipped_count: number;
  bookmarks: Bookmark[];
}

export interface ImportHtmlResponse {
  session: TabSession | null;
  created_count: number;
  duplicate_count: number;
  skipped_count: number;
}
