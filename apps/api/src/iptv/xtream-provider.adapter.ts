import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { IptvCredential } from './domain/credential';
import {
  CatalogCategory,
  ChannelEpg,
  CatalogItem,
  CatalogSnapshot,
  SeriesDetail,
} from './domain/catalog';
import { ProviderCircuitBreakerService } from './provider-circuit-breaker.service';
import { ProviderUrlPolicyService } from './provider-url-policy.service';

type Fetcher = typeof fetch;

export const XTREAM_FETCHER = Symbol('XTREAM_FETCHER');

interface XtreamCategory {
  category_id?: string | number;
  category_name?: string;
}

interface XtreamStream {
  stream_id?: string | number;
  series_id?: string | number;
  name?: string;
  stream_icon?: string;
  cover?: string;
  cover_big?: string;
  category_id?: string | number;
  plot?: string;
  releaseDate?: string;
  year?: string | number;
  container_extension?: string;
}

interface XtreamSeries extends XtreamStream {
  series_id?: string | number;
}

interface XtreamEpisode {
  id?: string | number;
  episode_num?: string | number;
  title?: string;
  container_extension?: string;
  info?: {
    plot?: string;
    duration_secs?: string | number;
  };
}

interface XtreamSeriesInfo {
  episodes?: Record<string, XtreamEpisode[]>;
}

interface XtreamEpgEntry {
  id?: string | number;
  epg_id?: string | number;
  title?: string;
  description?: string;
  start?: string;
  end?: string;
  start_timestamp?: string | number;
  stop_timestamp?: string | number;
}

interface XtreamShortEpg {
  epg_listings?: XtreamEpgEntry[];
}

export interface XtreamCredentialStatus {
  active: boolean;
  expiresAt?: Date;
  maxConnections?: number;
}

@Injectable()
export class XtreamProviderAdapter {
  private static readonly MAX_JSON_BYTES = 128 * 1024 * 1024;
  constructor(
    @Inject(XTREAM_FETCHER)
    private readonly fetcher: Fetcher = globalThis.fetch,
    private readonly circuitBreaker: ProviderCircuitBreakerService = new ProviderCircuitBreakerService(),
    private readonly urlPolicy: ProviderUrlPolicyService = new ProviderUrlPolicyService(),
  ) {}

  async fetchCatalog(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
  ): Promise<CatalogSnapshot> {
    return this.circuitBreaker.execute('xtream', () =>
      this.fetchCatalogUnsafe(credential),
    );
  }

  async fetchPreviewCatalog(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
    limitPerKind = 150,
  ): Promise<CatalogSnapshot> {
    const [auth, liveCategories, vodCategories, seriesCategories] =
      await Promise.all([
        this.request<Record<string, unknown>>(credential, ''),
        this.request<XtreamCategory[]>(credential, 'get_live_categories'),
        this.request<XtreamCategory[]>(credential, 'get_vod_categories'),
        this.request<XtreamCategory[]>(credential, 'get_series_categories'),
      ]);
    const userInfo = auth.user_info as
      { auth?: number; status?: string } | undefined;
    if (userInfo?.auth === 0 || userInfo?.status === 'Disabled') {
      throw new ServiceUnavailableException('Xtream credential is inactive');
    }
    // A provider can expose hundreds of categories. Fetch a small set of
    // categories in preview mode so the mobile UI shows real channel/movie/
    // series groups rather than only the provider's first category.
    const [live, vod, series] = await Promise.all([
      this.fetchCategoryPreview(
        credential,
        'get_live_streams',
        liveCategories,
        limitPerKind,
      ),
      this.fetchCategoryPreview(
        credential,
        'get_vod_streams',
        vodCategories,
        limitPerKind,
      ),
      this.fetchCategoryPreview(
        credential,
        'get_series',
        seriesCategories,
        limitPerKind,
      ),
    ]);
    return {
      provider: 'xtream',
      fetchedAt: new Date(),
      categories: [
        ...this.mapCategories(liveCategories, 'live'),
        ...this.mapCategories(vodCategories, 'vod'),
        ...this.mapCategories(seriesCategories, 'series'),
      ],
      items: [
        ...live
          .slice(0, limitPerKind)
          .map((item) => this.mapItem(item, 'live', credential)),
        ...vod
          .slice(0, limitPerKind)
          .map((item) => this.mapItem(item, 'vod', credential)),
        ...series
          .slice(0, limitPerKind)
          .map((item) => this.mapItem(item, 'series', credential)),
      ],
    };
  }

  async fetchCatalogPage(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
    kind: CatalogItem['kind'],
    categoryId: string,
    offset: number,
    limit: number,
  ): Promise<CatalogSnapshot> {
    return this.circuitBreaker.execute('xtream', async () => {
      const categoryAction =
        kind === 'live'
          ? 'get_live_categories'
          : kind === 'vod'
            ? 'get_vod_categories'
            : 'get_series_categories';
      const itemAction =
        kind === 'live'
          ? 'get_live_streams'
          : kind === 'vod'
            ? 'get_vod_streams'
            : 'get_series';
      const [auth, categories, values] = await Promise.all([
        this.request<Record<string, unknown>>(credential, ''),
        this.request<XtreamCategory[]>(credential, categoryAction),
        this.request<XtreamStream[]>(credential, itemAction, {
          category_id: categoryId,
        }),
      ]);
      const userInfo = auth.user_info as
        { auth?: number; status?: string } | undefined;
      if (userInfo?.auth === 0 || userInfo?.status === 'Disabled') {
        throw new ServiceUnavailableException('Xtream credential is inactive');
      }
      const matchingCategory = categories.filter(
        (category) => String(category.category_id) === categoryId,
      );
      const page = values.slice(offset, offset + limit);
      return {
        provider: 'xtream',
        fetchedAt: new Date(),
        categories: this.mapCategories(matchingCategory, kind).map(
          (category) => ({ ...category, itemCount: values.length }),
        ),
        items: page.map((item) => this.mapItem(item, kind, credential)),
        offset,
        limit,
        total: values.length,
        hasMore: offset + limit < values.length,
      };
    });
  }

  private async fetchCategoryPreview<T extends XtreamStream>(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
    action: 'get_live_streams' | 'get_vod_streams' | 'get_series',
    categories: XtreamCategory[],
    limit: number,
  ): Promise<T[]> {
    const selected = (Array.isArray(categories) ? categories : [])
      .filter((category) => category.category_id != null)
      .slice(0, 4);
    const responses = await Promise.allSettled(
      selected.map((category) =>
        this.request<T[]>(credential, action, {
          category_id: String(category.category_id),
        }),
      ),
    );
    const seen = new Set<string>();
    return responses
      .flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
      .filter((item) => {
        const id = String(item.stream_id ?? item.series_id ?? '');
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .slice(0, limit);
  }

  private async fetchCatalogUnsafe(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
  ): Promise<CatalogSnapshot> {
    const auth = await this.request<Record<string, unknown>>(credential, '');
    if (auth.user_info && typeof auth.user_info === 'object') {
      const userInfo = auth.user_info as { auth?: number; status?: string };
      if (userInfo.auth === 0 || userInfo.status === 'Disabled') {
        throw new ServiceUnavailableException('Xtream credential is inactive');
      }
    }

    const [liveCategories, vodCategories, seriesCategories] = await Promise.all(
      [
        this.request<XtreamCategory[]>(credential, 'get_live_categories'),
        this.request<XtreamCategory[]>(credential, 'get_vod_categories'),
        this.request<XtreamCategory[]>(credential, 'get_series_categories'),
      ],
    );
    // Large provider responses are intentionally fetched sequentially to bound
    // per-sync memory and upstream concurrency.
    const live = await this.request<XtreamStream[]>(
      credential,
      'get_live_streams',
    );
    const vod = await this.request<XtreamStream[]>(
      credential,
      'get_vod_streams',
    );
    const series = await this.request<XtreamSeries[]>(credential, 'get_series');

    const categories: CatalogCategory[] = [
      ...this.mapCategories(liveCategories, 'live'),
      ...this.mapCategories(vodCategories, 'vod'),
      ...this.mapCategories(seriesCategories, 'series'),
    ];
    const items: CatalogItem[] = [
      ...live.map((item) => this.mapItem(item, 'live', credential)),
      ...vod.map((item) => this.mapItem(item, 'vod', credential)),
      ...series.map((item) => this.mapItem(item, 'series', credential)),
    ];

    return {
      provider: 'xtream',
      fetchedAt: new Date(),
      categories: this.withItemCounts(categories, items),
      items,
    };
  }

  async validateCredential(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
  ): Promise<boolean> {
    try {
      return (await this.inspectCredential(credential)).active;
    } catch {
      return false;
    }
  }

  async inspectCredential(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
  ): Promise<XtreamCredentialStatus> {
    const response = await this.request<Record<string, unknown>>(
      credential,
      '',
    );
    const userInfo = response.user_info as
      | {
          auth?: number;
          status?: string;
          exp_date?: string | number;
          max_connections?: string | number;
        }
      | undefined;
    const expiresAtSeconds = Number(userInfo?.exp_date);
    const expiresAt =
      Number.isSafeInteger(expiresAtSeconds) && expiresAtSeconds > 0
        ? new Date(expiresAtSeconds * 1000)
        : undefined;
    const maxConnections = Number(userInfo?.max_connections);
    const inactiveStatuses = new Set(['disabled', 'expired', 'banned']);
    return {
      active:
        userInfo?.auth !== 0 &&
        !inactiveStatuses.has(userInfo?.status?.toLowerCase() ?? '') &&
        (!expiresAt || expiresAt.getTime() > Date.now()),
      expiresAt,
      maxConnections:
        Number.isSafeInteger(maxConnections) && maxConnections > 0
          ? maxConnections
          : undefined,
    };
  }

  async fetchSeriesDetail(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
    seriesId: string,
  ): Promise<SeriesDetail> {
    return this.circuitBreaker.execute('xtream', () =>
      this.fetchSeriesDetailUnsafe(credential, seriesId),
    );
  }

  async fetchShortEpg(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
    streamId: string,
    limit = 4,
  ): Promise<ChannelEpg> {
    if (!/^\d+$/.test(streamId)) {
      throw new ServiceUnavailableException('Invalid Xtream stream identifier');
    }
    const boundedLimit = Math.min(Math.max(limit, 1), 12);
    return this.circuitBreaker.execute('xtream-epg', async () => {
      const response = await this.request<XtreamShortEpg>(
        credential,
        'get_short_epg',
        { stream_id: streamId, limit: String(boundedLimit) },
      );
      const programmes = (response.epg_listings ?? [])
        .flatMap((entry) => {
          const title = this.decodeEpgText(entry.title)?.trim();
          if (!title) return [];
          const startTimestamp = this.normalizeTimestamp(entry.start_timestamp);
          const stopTimestamp = this.normalizeTimestamp(entry.stop_timestamp);
          return [
            {
              id: String(entry.id ?? entry.epg_id ?? '') || undefined,
              title,
              description:
                this.decodeEpgText(entry.description)?.trim() || undefined,
              start: entry.start || undefined,
              end: entry.end || undefined,
              startTimestamp: Number.isFinite(startTimestamp)
                ? startTimestamp
                : undefined,
              stopTimestamp: Number.isFinite(stopTimestamp)
                ? stopTimestamp
                : undefined,
            },
          ];
        })
        .sort(
          (left, right) =>
            (left.startTimestamp ?? 0) - (right.startTimestamp ?? 0),
        );
      return { streamId, programmes };
    });
  }

  private async fetchSeriesDetailUnsafe(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
    seriesId: string,
  ): Promise<SeriesDetail> {
    if (!/^\d+$/.test(seriesId)) {
      throw new ServiceUnavailableException('Invalid Xtream series identifier');
    }
    const response = await this.request<XtreamSeriesInfo>(
      credential,
      'get_series_info',
      { series_id: seriesId },
    );
    const episodes = Object.entries(response.episodes ?? {}).flatMap(
      ([seasonKey, values]) =>
        (Array.isArray(values) ? values : []).flatMap((value) => {
          if (value.id == null) return [];
          const id = String(value.id);
          const extension = this.safeExtension(value.container_extension);
          const duration = Number(value.info?.duration_secs);
          return [
            {
              id,
              seriesId,
              title:
                value.title?.trim() || `Episode ${value.episode_num ?? id}`,
              season: Number(seasonKey) || 0,
              episode: Number(value.episode_num) || 0,
              streamUrl: this.streamUrl(credential, 'series', id, extension),
              containerExtension: extension || undefined,
              description: value.info?.plot || undefined,
              durationSeconds:
                Number.isFinite(duration) && duration > 0
                  ? duration
                  : undefined,
            },
          ];
        }),
    );
    return { seriesId, episodes };
  }

  private async request<T>(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
    action: string,
    parameters: Record<string, string> = {},
  ): Promise<T> {
    const url = new URL('/player_api.php', `${credential.host}/`);
    url.searchParams.set('username', credential.username);
    url.searchParams.set('password', credential.password);
    if (action) url.searchParams.set('action', action);
    for (const [name, value] of Object.entries(parameters)) {
      url.searchParams.set(name, value);
    }
    await this.urlPolicy.assertAllowed(url);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60_000);
    try {
      const response = await this.fetcher(url, {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok)
        throw new Error(`Xtream returned HTTP ${response.status}`);
      const declaredLength = Number(response.headers.get('content-length'));
      if (
        Number.isFinite(declaredLength) &&
        declaredLength > XtreamProviderAdapter.MAX_JSON_BYTES
      ) {
        throw new Error('Xtream response is too large');
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength > XtreamProviderAdapter.MAX_JSON_BYTES) {
        throw new Error('Xtream response is too large');
      }
      return JSON.parse(new TextDecoder('utf-8').decode(bytes)) as T;
    } catch (error) {
      throw new ServiceUnavailableException(
        error instanceof Error && error.name === 'AbortError'
          ? 'Xtream provider timed out'
          : 'Xtream provider request failed',
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private mapCategories(
    values: XtreamCategory[],
    kind: CatalogItem['kind'],
  ): CatalogCategory[] {
    return (Array.isArray(values) ? values : [])
      .filter((value) => value.category_id != null && value.category_name)
      .map((value) => ({
        id: String(value.category_id),
        name: value.category_name!,
        kind,
      }));
  }

  private withItemCounts(
    categories: CatalogCategory[],
    items: CatalogItem[],
  ): CatalogCategory[] {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (!item.categoryId) continue;
      const key = `${item.kind}:${item.categoryId}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return categories.map((category) => ({
      ...category,
      itemCount: counts.get(`${category.kind}:${category.id}`) ?? 0,
    }));
  }

  private mapItem(
    value: XtreamStream,
    kind: CatalogItem['kind'],
    credential: Extract<IptvCredential, { type: 'xtream' }>,
  ): CatalogItem {
    const id = String(value.stream_id ?? value.series_id ?? '');
    const path =
      kind === 'live' ? 'live' : kind === 'vod' ? 'movie' : undefined;
    const extension =
      this.safeExtension(value.container_extension) ||
      (kind === 'live' ? 'ts' : '');
    return {
      id,
      title: value.name?.trim() || `Untitled ${kind} ${id}`,
      kind,
      categoryId:
        value.category_id == null ? undefined : String(value.category_id),
      streamUrl: path
        ? this.streamUrl(credential, path, id, extension)
        : undefined,
      // Xtream uses stream_icon for live/VOD, while series responses usually
      // expose their poster as cover (and some providers use cover_big).
      logoUrl:
        value.stream_icon?.trim() ||
        value.cover?.trim() ||
        value.cover_big?.trim() ||
        undefined,
      description: value.plot || undefined,
      year: value.year == null ? value.releaseDate : String(value.year),
    };
  }

  private streamUrl(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
    path: 'live' | 'movie' | 'series',
    id: string,
    extension = '',
  ): string {
    const suffix = extension ? `.${extension}` : '';
    const url = new URL(
      `/${path}/${encodeURIComponent(credential.username)}/${encodeURIComponent(credential.password)}/${encodeURIComponent(id)}${suffix}`,
      `${credential.host}/`,
    );
    return url.toString();
  }

  private safeExtension(value?: string): string {
    return value && /^[a-zA-Z0-9]{1,8}$/.test(value) ? value : '';
  }

  private decodeEpgText(value?: string): string | undefined {
    if (!value) return undefined;
    const trimmed = value.trim();
    if (
      !trimmed ||
      trimmed.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(trimmed)
    ) {
      return trimmed || undefined;
    }
    try {
      const decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim();
      return decoded && !decoded.includes('\uFFFD') ? decoded : trimmed;
    } catch {
      return trimmed;
    }
  }

  private normalizeTimestamp(value?: string | number): number | undefined {
    const timestamp = Number(value);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return undefined;
    return timestamp > 100_000_000_000
      ? Math.floor(timestamp / 1000)
      : timestamp;
  }
}
