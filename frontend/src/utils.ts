import {
  BookOpen,
  Briefcase,
  Code2,
  Compass,
  Cpu,
  Folder,
  Globe,
  Inbox,
  Library,
  Server,
  ShoppingBag,
  Sparkles,
  Tag,
  TrendingUp,
  Utensils,
  type LucideIcon,
} from "lucide-react";

const ICON_MAP: Record<string, LucideIcon> = {
  cpu: Cpu,
  "code-2": Code2,
  "book-open": BookOpen,
  sparkles: Sparkles,
  briefcase: Briefcase,
  "trending-up": TrendingUp,
  utensils: Utensils,
  "shopping-bag": ShoppingBag,
  compass: Compass,
  library: Library,
  inbox: Inbox,
  folder: Folder,
  server: Server,
  globe: Globe,
  tag: Tag,
};

export const CATEGORY_ICON_CHOICES = [
  "folder",
  "cpu",
  "code-2",
  "book-open",
  "sparkles",
  "briefcase",
  "trending-up",
  "utensils",
  "shopping-bag",
  "compass",
  "library",
  "server",
  "globe",
];

export const CATEGORY_COLOR_CHOICES = [
  "#6366f1",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#f97316",
  "#14b8a6",
  "#84cc16",
  "#64748b",
];

export function getCategoryIcon(iconKey: string): LucideIcon {
  return ICON_MAP[iconKey] ?? Folder;
}

export function formatRelativeDate(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const DOMAIN_GRADIENTS = [
  "from-indigo-500/20 via-violet-500/10 to-sky-500/20",
  "from-emerald-500/20 via-teal-500/10 to-cyan-500/20",
  "from-amber-500/20 via-orange-500/10 to-rose-500/20",
  "from-pink-500/20 via-fuchsia-500/10 to-purple-500/20",
  "from-sky-500/20 via-blue-500/10 to-indigo-500/20",
  "from-lime-500/20 via-emerald-500/10 to-teal-500/20",
];

export function domainGradient(domain: string): string {
  let hash = 0;
  for (let i = 0; i < domain.length; i += 1) {
    hash = (hash * 31 + domain.charCodeAt(i)) | 0;
  }
  return DOMAIN_GRADIENTS[Math.abs(hash) % DOMAIN_GRADIENTS.length];
}

export function faviconFallbackUrl(domain: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
}

export interface SnippetPart {
  text: string;
  highlight: boolean;
}

export function parseSnippet(raw: string): SnippetPart[] {
  const parts: SnippetPart[] = [];
  const regex = /\[\[(.*?)\]\]/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = regex.exec(raw);
  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: raw.slice(lastIndex, match.index), highlight: false });
    }
    parts.push({ text: match[1], highlight: true });
    lastIndex = match.index + match[0].length;
    match = regex.exec(raw);
  }
  if (lastIndex < raw.length) {
    parts.push({ text: raw.slice(lastIndex), highlight: false });
  }
  return parts;
}
