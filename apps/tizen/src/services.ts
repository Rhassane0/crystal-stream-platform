import {
  M3uParser,
  httpUrl,
  optimizeProvider,
  safeArtwork,
  itemKey,
} from "./domain.ts";
import type {
  AuthSession,
  PlayerSession,
  Provider,
  Catalog,
  Item,
  Kind,
  Episode,
  SeriesInfo,
  Programme,
} from "./domain.ts";
import { decodeJson } from "./codec.ts";
import type { CatalogDiskCache } from "./cache.ts";
export class HttpError extends Error {
  constructor(readonly status: number) {
    super("HTTP " + status);
  }
}
async function boundedText(
  response: Response,
  maxBytes: number,
): Promise<string> {
  if (Number(response.headers.get("Content-Length") || 0) > maxBytes)
    throw new Error("Response too large");
  if (!response.body || typeof TextDecoder === "undefined") {
    const text = await response.text();
    if (text.length > maxBytes) throw new Error("Response too large");
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0,
    text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) throw new Error("Response too large");
      text += decoder.decode(chunk.value, { stream: true });
    }
    return text + decoder.decode();
  } catch (error) {
    await reader.cancel();
    throw error;
  } finally {
    reader.releaseLock();
  }
}
export async function request(
  url: string,
  init: RequestInit = {},
  timeout = 25000,
  maxBytes = 12 * 1024 * 1024,
  registerCancel?: (cancel: () => void) => () => void,
): Promise<any> {
  if (
    typeof AbortController === "undefined" &&
    typeof XMLHttpRequest !== "undefined"
  ) {
    let unregister: (() => void) | undefined;
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(init.method || "GET", httpUrl(url));
      xhr.timeout = timeout;
      xhr.withCredentials = false;
      for (const [key, value] of Object.entries(init.headers || {}))
        xhr.setRequestHeader(key, String(value));
      xhr.onprogress = (event) => {
        if (event.loaded > maxBytes) {
          xhr.abort();
          reject(new Error("Response too large"));
        }
      };
      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) {
          reject(new HttpError(xhr.status));
          return;
        }
        try {
          if (xhr.responseText.length > maxBytes)
            throw new Error("Response too large");
          if (xhr.responseText)
            decodeJson(xhr.responseText).then(resolve, reject);
          else resolve({});
        } catch (error) {
          reject(error);
        }
      };
      xhr.onerror = () => reject(new Error("Network unavailable"));
      xhr.ontimeout = () => reject(new Error("Request timed out"));
      unregister = registerCancel?.(() => {
        xhr.abort();
        reject(new Error("Catalog request deferred during playback"));
      });
      xhr.send(init.body as string | undefined);
    }).finally(() => unregister?.());
  }
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : undefined;
  let timer: ReturnType<typeof setTimeout>;
  let unregister: (() => void) | undefined;
  const cancelled = new Promise<never>((_, reject) => {
    unregister = registerCancel?.(() => {
      controller?.abort();
      reject(new Error("Catalog request deferred during playback"));
    });
  });
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller?.abort();
      reject(new Error("Request timed out"));
    }, timeout);
  });
  try {
    return await Promise.race([
      deadline,
      cancelled,
      (async () => {
        const response = await fetch(httpUrl(url), {
          ...init,
          credentials: "omit",
          signal: controller?.signal,
        });
        if (!response.ok) throw new HttpError(response.status);
        const text = await boundedText(response, maxBytes);
        return text ? await decodeJson(text) : {};
      })(),
    ]);
  } finally {
    clearTimeout(timer!);
    unregister?.();
  }
}
export class ManagedClient {
  constructor(
    private api: string,
    private auth: string,
    private key: string,
    readonly installationId: string,
  ) {
    for (const url of [api, auth])
      if (new URL(url).protocol !== "https:")
        throw new Error("Account services require HTTPS");
  }
  private post(path: string, body: unknown, token: string) {
    return request(this.api + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    });
  }
  private authRequest(grant: string, body: unknown): Promise<AuthSession> {
    return request(this.auth + "/auth/v1/token?grant_type=" + grant, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: this.key },
      body: JSON.stringify(body),
    });
  }
  async signIn(
    email: string,
    password: string,
  ): Promise<{ auth: AuthSession; player: PlayerSession }> {
    const auth = await this.authRequest("password", { email, password });
    const player = await this.post(
      "/v1/mobile/session",
      {
        installationId: this.installationId,
        platform: "tizen_tv",
        name: "+Nova Samsung TV",
        appVersion: "0.1.0",
      },
      auth.access_token,
    );
    return { auth, player };
  }
  async refresh(
    auth: AuthSession,
    player: PlayerSession,
  ): Promise<{ auth: AuthSession; player: PlayerSession }> {
    const nextAuth = await this.authRequest("refresh_token", {
      refresh_token: auth.refresh_token,
    });
    const nextPlayer = await this.post(
      "/v1/mobile/session/refresh",
      {
        refreshToken: player.refreshToken,
        installationId: this.installationId,
      },
      nextAuth.access_token,
    );
    return { auth: nextAuth, player: nextPlayer };
  }
  logout(auth: AuthSession) {
    return this.post(
      "/v1/mobile/session/logout",
      { installationId: this.installationId },
      auth.access_token,
    );
  }
  catalog(
    token: string,
    kind?: Kind,
    categoryId?: string,
    offset = 0,
    search?: string,
  ): Promise<Catalog> {
    const params = new URLSearchParams({ offset: String(offset), limit: "72" });
    if (kind) params.set("kind", kind);
    if (categoryId) params.set("categoryId", categoryId);
    if (search) params.set("search", search);
    return request(this.api + "/v1/device-sessions/catalog?" + params, {
      headers: { Authorization: "Bearer " + token },
    });
  }
  series(token: string, id: string): Promise<{ episodes: Episode[] }> {
    return this.get(
      "/v1/device-sessions/catalog/series/" + encodeURIComponent(id),
      token,
    );
  }
  async resolve(token: string, item: Item): Promise<Item> {
    if (item.seriesId) {
      const episode = (await this.series(token, item.seriesId)).episodes.find(
        (x) => x.id === item.id,
      );
      if (!episode) throw new Error("Episode unavailable");
      return { ...item, ...episode };
    }
    const result = await this.catalog(
      token,
      item.kind,
      item.categoryId,
      0,
      item.title,
    );
    const found = result.items.find((x) => itemKey(x) === itemKey(item));
    if (!found) throw new Error("Saved item unavailable");
    return found;
  }
  epg(token: string, id: string): Promise<{ programmes: Programme[] }> {
    return this.get(
      "/v1/device-sessions/catalog/live/" + encodeURIComponent(id) + "/epg",
      token,
    );
  }
  private get(path: string, token: string) {
    return request(this.api + path, {
      headers: { Authorization: "Bearer " + token },
    });
  }
  heartbeat(token: string): Promise<{ nextHeartbeatInSeconds: number }> {
    return this.post("/v1/device-sessions/heartbeat", {}, token);
  }
  viewing(token: string, body: unknown) {
    return this.post("/v1/device-sessions/viewing/progress", body, token);
  }
  performance(
    token: string,
    metric: string,
    durationMs: number,
    outcome: string,
  ) {
    return this.post(
      "/v1/device-sessions/telemetry/performance",
      {
        metric,
        durationMs: Math.min(3600000, Math.max(0, Math.floor(durationMs))),
        outcome,
        platform: "tizen_tv",
      },
      token,
    );
  }
}
/** Provider text fields are free-form; keep short trimmed strings only. */
function text(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 600) : "";
}
export class PersonalClient {
  private liveHls = false;
  private revision = 0;
  private searchIndexes = new Map<
    Kind,
    Promise<(Item & { extension?: string })[]>
  >();
  private playbackActive = false;
  private cancellers = new Set<() => void>();
  setPlaybackActive(active: boolean) {
    this.playbackActive = active;
    if (active) {
      for (const cancel of this.cancellers) cancel();
      this.cancellers.clear();
    }
  }
  readonly provider: Provider;
  private m3u?: Catalog;
  private resident = new Map<string, any[]>();
  private inflight = new Map<string, Promise<any[]>>();
  constructor(
    provider: Provider,
    private disk?: CatalogDiskCache,
    private scope = "",
  ) {
    this.provider = optimizeProvider(provider);
  }
  private xtream(
    action?: string,
    extra: Record<string, string> = {},
    foreground = false,
  ) {
    const background = !foreground && action !== "get_short_epg";
    if (this.playbackActive && background)
      return Promise.reject(
        new Error("Catalog loading paused during playback"),
      );
    if (this.provider.type !== "xtream")
      throw new Error("Not an Xtream source");
    const host = httpUrl(this.provider.host).replace(/\/?$/, "/");
    const url = new URL("player_api.php", host);
    url.searchParams.set("username", this.provider.username);
    url.searchParams.set("password", this.provider.password);
    if (action) url.searchParams.set("action", action);
    for (const [key, value] of Object.entries(extra))
      url.searchParams.set(key, value);
    return request(
      url.href,
      {},
      25000,
      12 * 1024 * 1024,
      background
        ? (cancel) => {
            this.cancellers.add(cancel);
            return () => this.cancellers.delete(cancel);
          }
        : undefined,
    );
  }
  private stream(kind: Kind, id: string, extension: string) {
    if (this.provider.type !== "xtream")
      throw new Error("Not an Xtream source");
    const type =
      kind === "live" ? "live" : kind === "series" ? "series" : "movie";
    const ext = /^[a-zA-Z0-9]{1,8}$/.test(extension) ? extension : "mp4";
    return (
      httpUrl(this.provider.host).replace(/\/?$/, "/") +
      [type, this.provider.username, this.provider.password, id + "." + ext]
        .map(encodeURIComponent)
        .join("/")
    );
  }
  async catalog(): Promise<Catalog> {
    if (this.provider.type === "m3u") return this.loadM3u();
    const account = await this.xtream();
    this.liveHls =
      Array.isArray(account.user_info?.allowed_output_formats) &&
      account.user_info.allowed_output_formats.includes("m3u8");
    if (
      account.user_info &&
      (Number(account.user_info.auth) !== 1 ||
        /expired|disabled|banned/i.test(String(account.user_info.status)))
    )
      throw new HttpError(401);
    const categories = [];
    for (const kind of ["live", "vod", "series"] as Kind[]) {
      const rows = await this.xtream("get_" + kind + "_categories");
      if (!Array.isArray(rows)) throw new Error("Invalid categories response");
      for (const row of rows)
        categories.push({
          id: String(row.category_id),
          name: String(row.category_name),
          kind,
        });
    }
    return {
      provider: "xtream",
      fetchedAt: new Date().toISOString(),
      categories,
      items: [],
    };
  }
  async page(
    kind: Kind,
    categoryId: string,
    offset = 0,
    foreground = false,
    /** Cover priming passes false so it never evicts the categories the
        viewer is actually browsing from the two-entry resident cache. */
    retain = true,
  ): Promise<Catalog> {
    if (this.provider.type === "m3u") {
      const all = await this.loadM3u();
      const items = all.items.filter(
        (x) => x.kind === kind && x.categoryId === categoryId,
      );
      return {
        ...all,
        items: items.slice(offset, offset + 72),
        offset,
        total: items.length,
        hasMore: offset + 72 < items.length,
      };
    }
    const action =
      kind === "series" ? "get_series" : "get_" + kind + "_streams";
    const cacheKey = kind + ":" + categoryId;
    let rows = this.resident.get(cacheKey);
    if (!rows) {
      let pending = this.inflight.get(cacheKey);
      if (!pending) {
        pending = (async () => {
          const cached = await this.disk?.get<any[]>(
            this.scope,
            "category:" + cacheKey,
            30 * 60 * 1000,
          );
          const result =
            cached ||
            (await this.xtream(
              action,
              { category_id: categoryId },
              foreground,
            ));
          if (!Array.isArray(result))
            throw new Error("Invalid catalog response");
          if (result.length > 25000)
            throw new Error("Category item limit exceeded");
          if (!cached)
            void this.disk
              ?.put(this.scope, "category:" + cacheKey, result)
              .catch(() => {});
          return result;
        })().finally(() => {
          if (this.inflight.get(cacheKey) === pending)
            this.inflight.delete(cacheKey);
        });
        this.inflight.set(cacheKey, pending);
      }
      const revision = this.revision;
      rows = await pending;
      if (revision !== this.revision) throw new Error("Catalog refreshed");
      if (retain) {
        this.resident.set(cacheKey, rows);
        while (this.resident.size > 2)
          this.resident.delete(this.resident.keys().next().value!);
      }
    }
    // Touch on reads so paging the active category does not evict it first.
    if (retain) {
      this.resident.delete(cacheKey);
      this.resident.set(cacheKey, rows);
    }
    if (!Array.isArray(rows)) throw new Error("Invalid catalog response");
    const items: Item[] = rows.slice(offset, offset + 72).map((row) => {
      const id = String(row.stream_id ?? row.series_id);
      return {
        id,
        title: String(row.name || "Untitled"),
        kind,
        categoryId,
        streamUrl:
          kind === "series"
            ? undefined
            : this.stream(
                kind,
                id,
                kind === "live"
                  ? "ts"
                  : String(row.container_extension || "mp4"),
              ),
        browserStreamUrl:
          kind === "live" && this.liveHls
            ? this.stream(kind, id, "m3u8")
            : undefined,
        logoUrl: safeArtwork(row.stream_icon || row.cover),
        description: row.plot,
        year: String(row.year || ""),
      };
    });
    return {
      provider: "xtream",
      fetchedAt: new Date().toISOString(),
      categories: [],
      items,
      offset,
      total: rows.length,
      hasMore: offset + 72 < rows.length,
    };
  }
  async series(
    id: string,
  ): Promise<{ episodes: Episode[]; info?: SeriesInfo }> {
    if (this.provider.type === "m3u")
      throw new Error("This playlist has no series episode index");
    const result = await this.xtream("get_series_info", { series_id: id });
    const episodes: Episode[] = [];
    for (const [season, rows] of Object.entries(result.episodes || {})) {
      if (!Array.isArray(rows)) continue;
      for (const row of rows)
        episodes.push({
          id: String(row.id),
          seriesId: id,
          title: String(row.title || "Episode"),
          season: Number(season),
          episode: Number(row.episode_num),
          streamUrl: this.stream(
            "series",
            String(row.id),
            row.container_extension || "mp4",
          ),
          description: text(row.info?.plot),
          image: safeArtwork(row.info?.movie_image),
          durationSeconds: Number(row.info?.duration_secs) || undefined,
          airDate: text(row.info?.air_date),
        });
    }
    const info = result.info || {};
    const backdrop = Array.isArray(info.backdrop_path)
      ? info.backdrop_path[0]
      : info.backdrop_path;
    return {
      info: {
        backdrop: safeArtwork(backdrop),
        poster: safeArtwork(info.cover),
        plot: text(info.plot),
        genre: text(info.genre),
        rating: Number(info.rating) > 0 ? Number(info.rating).toFixed(1) : undefined,
        year: text(info.releaseDate || info.release_date).slice(0, 4) || undefined,
        cast: text(info.cast),
      },
      episodes: episodes.sort(
        (a, b) => a.season - b.season || a.episode - b.episode,
      ),
    };
  }
  /** Series details only (background request; paused during playback). */
  async seriesInfo(id: string): Promise<SeriesInfo> {
    return (await this.series(id)).info || {};
  }
  /** Movie details (Xtream get_vod_info); M3U playlists have none. */
  async vodInfo(id: string, foreground = true): Promise<SeriesInfo> {
    if (this.provider.type !== "xtream") return {};
    const result = await this.xtream("get_vod_info", { vod_id: id }, foreground);
    const info = result?.info || {};
    const clock = /^(\d+):(\d\d):(\d\d)$/.exec(text(info.duration));
    const seconds = clock
      ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3])
      : Number(info.duration_secs) > 600
        ? Number(info.duration_secs)
        : Number(info.episode_run_time || info.runtime) * 60 || undefined;
    const backdrop = Array.isArray(info.backdrop_path)
      ? info.backdrop_path[0]
      : info.backdrop_path;
    return {
      backdrop: safeArtwork(backdrop),
      poster: safeArtwork(info.movie_image || info.cover_big),
      plot: text(info.plot || info.description),
      genre: text(info.genre),
      rating: Number(info.rating) > 0 ? Number(info.rating).toFixed(1) : undefined,
      year: text(info.releasedate).slice(0, 4) || undefined,
      cast: text(info.cast || info.actors),
      director: text(info.director),
      country: text(info.country),
      durationSeconds: seconds || undefined,
    };
  }
  async search(
    query: string,
    current: () => boolean = () => true,
  ): Promise<Item[]> {
    if (this.provider.type === "m3u")
      return (await this.loadM3u()).items
        .filter((x) => x.title.toLowerCase().includes(query.toLowerCase()))
        .slice(0, 72);
    const matches: Item[] = [];
    for (const kind of ["live", "vod", "series"] as Kind[]) {
      if (!current()) return [];
      let pending = this.searchIndexes.get(kind);
      if (!pending) {
        pending = this.xtream(
          kind === "series" ? "get_series" : "get_" + kind + "_streams",
        ).then(async (rows) => {
          if (!Array.isArray(rows) || rows.length > 25000)
            throw new Error("Search index limit exceeded");
          const items: (Item & { extension?: string })[] = [];
          for (let index = 0; index < rows.length; index++) {
            if (index % 500 === 0)
              await new Promise((resolve) => setTimeout(resolve, 0));
            const row = rows[index],
              id = String(row.stream_id ?? row.series_id);
            items.push({
              id,
              title: String(row.name || ""),
              kind,
              categoryId: String(row.category_id),
              logoUrl: safeArtwork(row.stream_icon || row.cover),
              extension:
                kind === "live" ? "ts" : row.container_extension || "mp4",
            });
          }
          return items;
        });
        this.searchIndexes.set(kind, pending);
        void pending.catch(() => {
          if (this.searchIndexes.get(kind) === pending)
            this.searchIndexes.delete(kind);
        });
      }
      const items = await pending;
      for (let index = 0; index < items.length; index++) {
        if (index % 500 === 0) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          if (!current()) return [];
        }
        const item = items[index];
        if (!item.title.toLowerCase().includes(query.toLowerCase())) continue;
        matches.push({
          ...item,
          streamUrl:
            kind === "series"
              ? undefined
              : this.stream(kind, item.id, item.extension || "mp4"),
          browserStreamUrl:
            kind === "live" && this.liveHls
              ? this.stream(kind, item.id, "m3u8")
              : undefined,
        });
        if (matches.length >= 72) return matches;
      }
    }
    return matches;
  }
  async invalidate() {
    this.revision++;
    for (const cancel of this.cancellers) cancel();
    this.searchIndexes.clear();
    this.inflight.clear();
    this.resident.clear();
    this.m3u = undefined;
    await this.disk?.clear(this.scope, "category:");
  }
  async resolve(item: Item): Promise<Item> {
    if (item.streamUrl || (item.kind === "series" && !item.seriesId))
      return item;
    if (item.seriesId) {
      const episode = (await this.series(item.seriesId)).episodes.find(
        (x) => x.id === item.id,
      );
      if (!episode) throw new Error("Episode unavailable");
      return { ...item, ...episode };
    }
    if (!item.categoryId) throw new Error("Saved item has no category");
    let offset = 0;
    do {
      const page = await this.page(item.kind, item.categoryId, offset, true);
      const found = page.items.find((x) => x.id === item.id);
      if (found) return found;
      if (!page.hasMore) break;
      offset += 72;
    } while (offset < 25000);
    throw new Error("Saved item unavailable");
  }
  async epg(id: string): Promise<{ programmes: Programme[] }> {
    if (this.provider.type === "m3u") return { programmes: [] };
    const result = await this.xtream("get_short_epg", {
      stream_id: id,
      limit: "4",
    });
    const decode = (text: string) => {
      try {
        return decodeURIComponent(
          Array.from(
            atob(text),
            (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"),
          ).join(""),
        );
      } catch {
        return text || "";
      }
    };
    return {
      programmes: (result.epg_listings || []).map((x: any) => ({
        title: decode(x.title),
        description: decode(x.description),
        start: x.start,
        end: x.end,
      })),
    };
  }
  private async loadM3u(): Promise<Catalog> {
    if (this.m3u) return this.m3u;
    if (this.provider.type !== "m3u") throw new Error("Not an M3U source");
    const cached = await this.disk?.get<{
      catalog: Catalog;
      etag?: string;
      modified?: string;
    }>(this.scope, "m3u");
    const headers: Record<string, string> = {};
    if (cached?.etag) headers["If-None-Match"] = cached.etag;
    if (cached?.modified) headers["If-Modified-Since"] = cached.modified;
    const controller =
      typeof AbortController === "undefined"
        ? undefined
        : new AbortController();
    const deadline = setTimeout(() => controller?.abort(), 45000);
    let response: Response;
    try {
      response = await fetch(httpUrl(this.provider.url), {
        credentials: "omit",
        headers,
        signal: controller?.signal,
      });
    } catch (error) {
      clearTimeout(deadline);
      throw error;
    }
    if (response.status === 304 && cached) {
      clearTimeout(deadline);
      this.m3u = cached.catalog;
      return this.m3u;
    }
    if (cached && !response.ok && ![401, 403].includes(response.status)) {
      clearTimeout(deadline);
      this.m3u = cached.catalog;
      return this.m3u;
    }
    if (!response.ok) {
      clearTimeout(deadline);
      throw new HttpError(response.status);
    }
    const maxBytes = 32 * 1024 * 1024;
    let bytes = 0;
    const parser = new M3uParser(response.url || this.provider.url);
    if (response.body && typeof TextDecoder !== "undefined") {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      try {
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > maxBytes) throw new Error("Playlist too large");
          parser.push(decoder.decode(chunk.value, { stream: true }));
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        parser.push(decoder.decode(), true);
      } catch (error) {
        await reader.cancel();
        throw error;
      } finally {
        reader.releaseLock();
        clearTimeout(deadline);
      }
    } else {
      try {
        const text = await response.text();
        if (text.length > maxBytes) throw new Error("Playlist too large");
        for (let start = 0; start < text.length; start += 65536) {
          parser.push(text.slice(start, start + 65536));
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        parser.push("", true);
      } finally {
        clearTimeout(deadline);
      }
    }
    if (!parser.items.length) throw new Error("No playable items in playlist");
    this.m3u = {
      provider: "m3u",
      fetchedAt: new Date().toISOString(),
      categories: Array.from(parser.categories.values()),
      items: parser.items,
    };
    void this.disk
      ?.put(this.scope, "m3u", {
        catalog: this.m3u,
        etag: response.headers.get("ETag") || undefined,
        modified: response.headers.get("Last-Modified") || undefined,
      })
      .catch(() => {});
    return this.m3u;
  }
}
export function publicItems(items: Item[]): Item[] {
  // Never put credential-bearing media URLs in plaintext preference storage.
  return items.map(
    ({ id, title, kind, categoryId, year, description, seriesId }) => ({
      id,
      title,
      kind,
      categoryId,
      year,
      description,
      seriesId,
    }),
  );
}
export function findByKey(items: Item[], key: string) {
  return items.find((x) => itemKey(x) === key);
}
