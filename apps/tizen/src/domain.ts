export type Kind = "live" | "vod" | "series";
export interface Item {
  id: string;
  title: string;
  kind: Kind;
  categoryId?: string;
  streamUrl?: string;
  browserStreamUrl?: string;
  seriesId?: string;
  logoUrl?: string;
  description?: string;
  year?: string;
  /** Playlist ranking hints: when it was added (Unix seconds), rating /10. */
  added?: number;
  rating?: number;
}
export interface Category {
  id: string;
  name: string;
  kind: Kind;
  itemCount?: number;
  /** Account catalogs: the package's first artwork, chosen by the server. */
  coverUrl?: string;
}
export interface Catalog {
  provider: string;
  fetchedAt: string;
  categories: Category[];
  items: Item[];
  hasMore?: boolean;
  total?: number;
  offset?: number;
  rails?: {
    trending?: Item[];
    latest?: Item[];
    recommended?: Item[];
    popularLive?: Item[];
  };
}
export interface Episode {
  id: string;
  seriesId: string;
  title: string;
  season: number;
  episode: number;
  streamUrl: string;
  description?: string;
  image?: string;
  durationSeconds?: number;
  airDate?: string;
}
/** Optional provider details shown on the series screen. */
export interface SeriesInfo {
  backdrop?: string;
  plot?: string;
  genre?: string;
  rating?: string;
  year?: string;
  cast?: string;
  director?: string;
  /** Portrait poster from the details record (fills gaps in list data). */
  poster?: string;
  country?: string;
  durationSeconds?: number;
}
export interface Programme {
  title: string;
  description?: string;
  start?: string;
  end?: string;
}
export type Provider =
  | { type: "xtream"; host: string; username: string; password: string }
  | { type: "m3u"; url: string };
export interface AuthSession {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: { id: string; email?: string };
}
export interface PlayerSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  deviceId: string;
  subscriptionId: string;
}
export type SavedSession =
  | { mode: "managed"; auth: AuthSession; player: PlayerSession }
  | { mode: "personal"; provider: Provider };
export function itemKey(item: Pick<Item, "kind" | "id" | "seriesId">): string {
  if (item.seriesId) return "series:" + item.seriesId + ":episode:" + item.id;
  return item.kind + ":" + item.id;
}
export function packageName(name: string): string {
  return name
    .replace(/^\s*\d+\s*[-–]\s*/, "")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
export function httpUrl(value: string, base?: string): string {
  const url = new URL(value, base);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error("Invalid provider URL");
  return url.href;
}
export function safeArtwork(value?: string): string | undefined {
  try {
    return value ? httpUrl(value) : undefined;
  } catch {
    return undefined;
  }
}
export function mergeItems(
  existing: Item[],
  incoming: Item[],
  max = 900,
): Item[] {
  const result = new Map<string, Item>();
  for (const item of existing.concat(incoming)) result.set(itemKey(item), item);
  return Array.from(result.values()).slice(-max);
}
/** The same provider over plain http:// when it was given as https://, or
    undefined. Phones often turn a copied http:// playlist link into https://,
    which most IPTV panels do not serve. */
export function cleartextProvider(provider: Provider): Provider | undefined {
  const downgrade = (value: string) =>
    /^https:\/\//i.test(value.trim()) ? "http://" + value.trim().slice(8) : undefined;
  if (provider.type === "xtream") {
    const host = downgrade(provider.host);
    return host ? { ...provider, host } : undefined;
  }
  const url = downgrade(provider.url);
  return url ? { ...provider, url } : undefined;
}
export function optimizeProvider(provider: Provider): Provider {
  if (provider.type !== "m3u") return provider;
  const url = new URL(httpUrl(provider.url));
  if (
    /\/get\.php$/.test(url.pathname) &&
    url.searchParams.get("username") &&
    url.searchParams.get("password")
  ) {
    return {
      type: "xtream",
      host: url.origin + url.pathname.replace(/get\.php$/, ""),
      username: url.searchParams.get("username")!,
      password: url.searchParams.get("password")!,
    };
  }
  return provider;
}
export class M3uParser {
  private pending = "";
  private metadata:
    { title: string; logoUrl?: string; group: string; kind: Kind } | undefined;
  readonly items: Item[] = [];
  readonly categories = new Map<string, Category>();
  constructor(
    private sourceUrl: string,
    private maxItems = 25000,
  ) {}
  push(chunk: string, final = false): void {
    this.pending += chunk;
    if (this.pending.length > 1024 * 1024 && !this.pending.includes("\n"))
      throw new Error("Playlist line too large");
    const lines = this.pending.split(/\r?\n/);
    this.pending = final ? "" : lines.pop()!;
    for (const raw of lines) {
      if (raw.length > 1024 * 1024) throw new Error("Playlist line too large");
      const line = raw.trim();
      if (line.startsWith("#EXTINF:")) {
        const attributes: Record<string, string> = {};
        line.replace(/([\w-]+)="([^"]*)"/g, (_, key, value) => {
          attributes[key] = value;
          return "";
        });
        let comma = -1,
          quoted = false;
        for (let i = 0; i < line.length; i++) {
          if (line[i] === '"') quoted = !quoted;
          else if (line[i] === "," && !quoted) {
            comma = i;
            break;
          }
        }
        const group = attributes["group-title"] || "General";
        const kind: Kind = /series|مسلسل/i.test(group)
          ? "series"
          : /movie|vod|فيلم|أفلام/i.test(group)
            ? "vod"
            : "live";
        this.metadata = {
          title:
            (comma < 0 ? attributes["tvg-name"] : line.slice(comma + 1)) ||
            "Untitled",
          logoUrl: safeArtwork(attributes["tvg-logo"]),
          group,
          kind,
        };
      } else if (line && !line.startsWith("#") && this.metadata) {
        const meta = this.metadata;
        this.metadata = undefined;
        let streamUrl: string;
        try {
          streamUrl = httpUrl(line, this.sourceUrl);
        } catch {
          continue;
        }
        if (this.items.length >= this.maxItems)
          throw new Error("Playlist item limit exceeded");
        const categoryId = meta.kind + ":" + meta.group;
        this.categories.set(categoryId, {
          id: categoryId,
          name: meta.group,
          kind: meta.kind,
        });
        this.items.push({
          id: stableHash(streamUrl),
          title: meta.title,
          kind: meta.kind,
          categoryId,
          logoUrl: meta.logoUrl,
          streamUrl,
        });
      }
    }
  }
}
export function stableHash(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++)
    hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16);
}
export function performanceProfile(
  version: string,
  setting: "auto" | "full" | "lite",
) {
  const major = parseFloat(version);
  const lite =
    setting === "lite" ||
    (setting === "auto" && Number.isFinite(major) && major < 6);
  return {
    lite,
    windowSize: lite ? 36 : 72,
    cachePages: lite ? 12 : 32,
    rotateHero: !lite,
    artworkWidth: lite ? 320 : 640,
  };
}
