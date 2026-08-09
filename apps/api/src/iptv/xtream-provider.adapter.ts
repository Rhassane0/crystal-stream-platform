import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { IptvCredential } from './domain/credential';
import {
  CatalogCategory,
  CatalogItem,
  CatalogSnapshot,
  SeriesDetail,
} from './domain/catalog';
import { ProviderCircuitBreakerService } from './provider-circuit-breaker.service';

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
  category_id?: string | number;
  plot?: string;
  releaseDate?: string;
  year?: string | number;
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

@Injectable()
export class XtreamProviderAdapter {
  private static readonly MAX_JSON_BYTES = 128 * 1024 * 1024;
  constructor(
    @Inject(XTREAM_FETCHER)
    private readonly fetcher: Fetcher = globalThis.fetch,
    private readonly circuitBreaker: ProviderCircuitBreakerService = new ProviderCircuitBreakerService(),
  ) {}

  async fetchCatalog(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
  ): Promise<CatalogSnapshot> {
    return this.circuitBreaker.execute('xtream', () => this.fetchCatalogUnsafe(credential));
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
      | { auth?: number; status?: string }
      | undefined;
    if (userInfo?.auth === 0 || userInfo?.status === 'Disabled') {
      throw new ServiceUnavailableException('Xtream credential is inactive');
    }
    const liveCategory = liveCategories[0];
    const vodCategory = vodCategories[0];
    const seriesCategory = seriesCategories[0];
    const [live, vod, series] = await Promise.all([
      liveCategory
        ? this.request<XtreamStream[]>(credential, 'get_live_streams', {
            category_id: String(liveCategory.category_id),
          })
        : Promise.resolve([]),
      vodCategory
        ? this.request<XtreamStream[]>(credential, 'get_vod_streams', {
            category_id: String(vodCategory.category_id),
          })
        : Promise.resolve([]),
      seriesCategory
        ? this.request<XtreamSeries[]>(credential, 'get_series', {
            category_id: String(seriesCategory.category_id),
          })
        : Promise.resolve([]),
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
        ...live.slice(0, limitPerKind).map((item) => this.mapItem(item, 'live', credential)),
        ...vod.slice(0, limitPerKind).map((item) => this.mapItem(item, 'vod', credential)),
        ...series.slice(0, limitPerKind).map((item) => this.mapItem(item, 'series', credential)),
      ],
    };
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

    const [liveCategories, vodCategories, seriesCategories] = await Promise.all([
        this.request<XtreamCategory[]>(credential, 'get_live_categories'),
        this.request<XtreamCategory[]>(credential, 'get_vod_categories'),
        this.request<XtreamCategory[]>(credential, 'get_series_categories'),
      ]);
    // Large provider responses are intentionally fetched sequentially to bound
    // per-sync memory and upstream concurrency.
    const live = await this.request<XtreamStream[]>(credential, 'get_live_streams');
    const vod = await this.request<XtreamStream[]>(credential, 'get_vod_streams');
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

    return { provider: 'xtream', fetchedAt: new Date(), categories, items };
  }

  async validateCredential(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
  ): Promise<boolean> {
    try {
      const response = await this.request<Record<string, unknown>>(
        credential,
        '',
      );
      const userInfo = response.user_info as
        { auth?: number; status?: string } | undefined;
      return userInfo?.auth !== 0 && userInfo?.status !== 'Disabled';
    } catch {
      return false;
    }
  }

  async fetchSeriesDetail(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
    seriesId: string,
  ): Promise<SeriesDetail> {
    return this.circuitBreaker.execute('xtream', () => this.fetchSeriesDetailUnsafe(credential, seriesId));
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

  private mapItem(
    value: XtreamStream,
    kind: CatalogItem['kind'],
    credential: Extract<IptvCredential, { type: 'xtream' }>,
  ): CatalogItem {
    const id = String(value.stream_id ?? value.series_id ?? '');
    const path =
      kind === 'live' ? 'live' : kind === 'vod' ? 'movie' : undefined;
    return {
      id,
      title: value.name?.trim() || `Untitled ${kind} ${id}`,
      kind,
      categoryId:
        value.category_id == null ? undefined : String(value.category_id),
      streamUrl: path ? this.streamUrl(credential, path, id) : undefined,
      logoUrl: value.stream_icon || undefined,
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
}
