import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpException,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PlayerSessionGuard } from '../sessions/player-session.guard';
import type { PlayerAuthenticatedRequest } from '../sessions/player-session.guard';
import { CatalogService } from './catalog.service';
import type { CatalogSnapshot } from './domain/catalog';
import {
  canonicalizeCredential,
  IptvCredential,
  xtreamCredentialFromM3u,
} from './domain/credential';
import {
  DebugIptvPreviewDto,
  IptvCatalogQueryDto,
  PerformanceSampleDto,
  ViewingProgressDto,
} from './iptv.dto';
import { M3uProviderAdapter } from './m3u-provider.adapter';
import { XtreamProviderAdapter } from './xtream-provider.adapter';
import { createHash, timingSafeEqual } from 'node:crypto';
import { PerformanceTelemetryService } from '../observability/performance-telemetry.service';
import { ContentDiscoveryService } from './content-discovery.service';

@Controller('device-sessions')
export class IptvController {
  private readonly previewCache = new Map<
    string,
    { expiresAt: number; snapshot: CatalogSnapshot }
  >();

  constructor(
    private readonly catalog: CatalogService,
    private readonly xtream: XtreamProviderAdapter,
    private readonly m3u: M3uProviderAdapter,
    private readonly performance: PerformanceTelemetryService,
    private readonly discovery: ContentDiscoveryService,
  ) {}

  @Get('debug/iptv-preview')
  async getDebugPreview(@Headers('x-crystal-preview-key') previewKey?: string) {
    this.assertDebugPreviewEnabled(previewKey);
    const host = process.env.TEST_IPTV_HOST?.replace(/\/$/, '');
    const username = process.env.TEST_IPTV_USERNAME;
    const password = process.env.TEST_IPTV_PASSWORD;
    if (!host || !username || !password) {
      throw new ForbiddenException('Test IPTV configuration is unavailable');
    }
    return this.fetchBoundedXtreamPreview({
      type: 'xtream',
      host,
      username,
      password,
    });
  }

  @Post('debug/iptv-preview')
  async previewManualPlaylist(
    @Body() input: DebugIptvPreviewDto,
    @Headers('x-crystal-preview-key') previewKey?: string,
  ) {
    this.assertDebugPreviewEnabled(previewKey);
    if (input.type === 'xtream') {
      return this.fetchBoundedXtreamPreview({
        type: 'xtream',
        host: input.host!,
        username: input.username!,
        password: input.password!,
      });
    }

    const xtreamCredential = xtreamCredentialFromM3u({
      type: 'm3u',
      url: input.url!,
    });
    if (xtreamCredential) {
      return this.fetchBoundedXtreamPreview(xtreamCredential);
    }
    return this.boundSnapshot(
      await this.m3u.fetchCatalog({ type: 'm3u', url: input.url! }),
    );
  }

  @Post('debug/iptv-preview/page')
  async previewManualPlaylistPage(
    @Query() query: IptvCatalogQueryDto,
    @Body() input: DebugIptvPreviewDto,
    @Headers('x-crystal-preview-key') previewKey?: string,
  ) {
    this.assertDebugPreviewEnabled(previewKey);
    if (!query.kind || !query.categoryId) {
      throw new BadRequestException(
        'Preview paging requires a media kind and provider category',
      );
    }
    const credential =
      input.type === 'xtream'
        ? {
            type: 'xtream' as const,
            host: input.host!,
            username: input.username!,
            password: input.password!,
          }
        : xtreamCredentialFromM3u({ type: 'm3u', url: input.url! });
    if (!credential) {
      throw new BadRequestException(
        'Preview paging requires Xtream credentials or a standard get.php M3U URL',
      );
    }
    return this.xtream.fetchCatalogPage(
      credential,
      query.kind,
      query.categoryId,
      query.offset,
      query.limit,
    );
  }

  @Get('debug/iptv-preview/page')
  async getConfiguredDebugPreviewPage(
    @Query() query: IptvCatalogQueryDto,
    @Headers('x-crystal-preview-key') previewKey?: string,
  ) {
    this.assertDebugPreviewEnabled(previewKey);
    if (!query.kind || !query.categoryId) {
      throw new BadRequestException(
        'Preview paging requires a media kind and provider category',
      );
    }
    const host = process.env.TEST_IPTV_HOST?.replace(/\/$/, '');
    const username = process.env.TEST_IPTV_USERNAME;
    const password = process.env.TEST_IPTV_PASSWORD;
    if (!host || !username || !password) {
      throw new ForbiddenException('Test IPTV configuration is unavailable');
    }
    return this.xtream.fetchCatalogPage(
      { type: 'xtream', host, username, password },
      query.kind,
      query.categoryId,
      query.offset,
      query.limit,
    );
  }

  @Get('debug/iptv-preview/series/:seriesId')
  async getConfiguredDebugSeries(
    @Param('seriesId') seriesId: string,
    @Headers('x-crystal-preview-key') previewKey?: string,
  ) {
    this.assertDebugPreviewEnabled(previewKey);
    this.assertSeriesId(seriesId);
    const host = process.env.TEST_IPTV_HOST?.replace(/\/$/, '');
    const username = process.env.TEST_IPTV_USERNAME;
    const password = process.env.TEST_IPTV_PASSWORD;
    if (!host || !username || !password) {
      throw new ForbiddenException('Test IPTV configuration is unavailable');
    }
    return this.xtream.fetchSeriesDetail(
      { type: 'xtream', host, username, password },
      seriesId,
    );
  }

  @Post('debug/iptv-preview/series/:seriesId')
  async getManualDebugSeries(
    @Param('seriesId') seriesId: string,
    @Body() input: DebugIptvPreviewDto,
    @Headers('x-crystal-preview-key') previewKey?: string,
  ) {
    this.assertDebugPreviewEnabled(previewKey);
    this.assertSeriesId(seriesId);
    const credential =
      input.type === 'xtream'
        ? {
            type: 'xtream' as const,
            host: input.host!,
            username: input.username!,
            password: input.password!,
          }
        : xtreamCredentialFromM3u({ type: 'm3u', url: input.url! });
    if (!credential) {
      throw new BadRequestException(
        'Series details require Xtream credentials or a standard get.php M3U URL',
      );
    }
    return this.xtream.fetchSeriesDetail(credential, seriesId);
  }

  @Get('debug/iptv-preview/epg/:streamId')
  async getConfiguredDebugEpg(
    @Param('streamId') streamId: string,
    @Headers('x-crystal-preview-key') previewKey?: string,
  ) {
    this.assertDebugPreviewEnabled(previewKey);
    this.assertStreamId(streamId);
    const host = process.env.TEST_IPTV_HOST?.replace(/\/$/, '');
    const username = process.env.TEST_IPTV_USERNAME;
    const password = process.env.TEST_IPTV_PASSWORD;
    if (!host || !username || !password) {
      throw new ForbiddenException('Test IPTV configuration is unavailable');
    }
    return this.xtream.fetchShortEpg(
      { type: 'xtream', host, username, password },
      streamId,
    );
  }

  @Post('debug/iptv-preview/epg/:streamId')
  async getManualDebugEpg(
    @Param('streamId') streamId: string,
    @Body() input: DebugIptvPreviewDto,
    @Headers('x-crystal-preview-key') previewKey?: string,
  ) {
    this.assertDebugPreviewEnabled(previewKey);
    this.assertStreamId(streamId);
    const credential =
      input.type === 'xtream'
        ? {
            type: 'xtream' as const,
            host: input.host!,
            username: input.username!,
            password: input.password!,
          }
        : xtreamCredentialFromM3u({ type: 'm3u', url: input.url! });
    if (!credential) return { streamId, programmes: [] };
    return this.xtream.fetchShortEpg(credential, streamId);
  }

  @Get('catalog')
  @UseGuards(PlayerSessionGuard)
  async getCatalog(
    @Req() request: PlayerAuthenticatedRequest,
    @Query() query: IptvCatalogQueryDto,
  ) {
    const started = Date.now();
    if (query.kind && query.categoryId && !query.search) {
      try {
        const page = await this.catalog.getCatalogPage(
          request.playerSession!,
          query.kind,
          query.categoryId,
          query.offset,
          query.limit,
        );
        await this.performance.record(
          'category_load',
          Date.now() - started,
          page.stale ? 'stale' : 'success',
          { provider: page.provider },
        );
        return page;
      } catch (error) {
        await this.performance.record(
          'category_load',
          Date.now() - started,
          'failure',
        );
        throw error;
      }
    }
    let catalog: CatalogSnapshot;
    try {
      catalog = await this.catalog.getCatalog(request.playerSession!);
      const rails = await this.discovery.getRails(
        request.playerSession!,
        catalog.items,
      );
      const categories = await this.catalog.withCategoryCovers(
        request.playerSession!,
        catalog,
      );
      catalog = { ...catalog, rails, categories };
      await this.performance.record(
        'home_load',
        Date.now() - started,
        catalog.stale ? 'stale' : 'success',
        { provider: catalog.provider },
      );
    } catch (error) {
      await this.performance.record(
        'home_load',
        Date.now() - started,
        error instanceof HttpException && error.getStatus() === 202
          ? 'preparing'
          : 'failure',
      );
      throw error;
    }
    const search = this.normalizeSearch(query.search);
    const kinds = query.kind
      ? [query.kind]
      : (['live', 'vod', 'series'] as const);
    const itemsByKind = kinds.map((kind) => {
      const matching = catalog.items.filter(
        (item) =>
          item.kind === kind &&
          (!query.categoryId || item.categoryId === query.categoryId) &&
          (!search || this.matchesSearch(item, search)),
      );
      return {
        total: matching.length,
        items: matching.slice(query.offset, query.offset + query.limit),
      };
    });
    const items = itemsByKind.flatMap((page) => page.items);
    const matchingCategoryKeys = new Set(
      items.map((item) => `${item.kind}:${item.categoryId ?? ''}`),
    );
    return {
      ...catalog,
      categories: catalog.categories.filter(
        (category) =>
          kinds.includes(category.kind) &&
          (!query.categoryId || category.id === query.categoryId) &&
          (!search ||
            matchingCategoryKeys.has(`${category.kind}:${category.id}`)),
      ),
      items,
      offset: query.offset,
      limit: query.limit,
      total: itemsByKind.reduce((sum, page) => sum + page.total, 0),
      hasMore: itemsByKind.some(
        (page) => query.offset + query.limit < page.total,
      ),
    };
  }

  private normalizeSearch(value?: string): string | undefined {
    const normalized = value?.trim().normalize('NFKC').toLocaleLowerCase();
    return normalized || undefined;
  }

  private matchesSearch(
    item: CatalogSnapshot['items'][number],
    search: string,
  ): boolean {
    return `${item.title} ${item.description ?? ''} ${item.year ?? ''}`
      .normalize('NFKC')
      .toLocaleLowerCase()
      .includes(search);
  }

  @Get('catalog/series/:seriesId')
  @UseGuards(PlayerSessionGuard)
  getSeriesDetail(
    @Req() request: PlayerAuthenticatedRequest,
    @Param('seriesId') seriesId: string,
  ) {
    if (!/^\d+$/.test(seriesId)) {
      throw new BadRequestException('Invalid series identifier');
    }
    return this.catalog.getSeriesDetail(request.playerSession!, seriesId);
  }

  @Get('catalog/live/:streamId/epg')
  @UseGuards(PlayerSessionGuard)
  getChannelEpg(
    @Req() request: PlayerAuthenticatedRequest,
    @Param('streamId') streamId: string,
  ) {
    this.assertStreamId(streamId);
    return this.catalog.getChannelEpg(request.playerSession!, streamId);
  }

  @Post('telemetry/performance')
  @UseGuards(PlayerSessionGuard)
  async recordPerformance(@Body() input: PerformanceSampleDto) {
    await this.performance.record(
      input.metric,
      input.durationMs,
      input.outcome,
      {
        platform: input.platform,
      },
    );
    return { accepted: true } as const;
  }

  @Post('viewing/progress')
  @UseGuards(PlayerSessionGuard)
  async recordViewing(
    @Req() request: PlayerAuthenticatedRequest,
    @Body() input: ViewingProgressDto,
  ) {
    await this.discovery.record(request.playerSession!, input);
    return { accepted: true } as const;
  }

  private assertDebugPreviewEnabled(previewKey?: string) {
    if (process.env.NODE_ENV !== 'production') return;
    const expectedKey = process.env.IPTV_REMOTE_PREVIEW_KEY;
    if (
      process.env.IPTV_REMOTE_PREVIEW_ENABLED !== 'true' ||
      !expectedKey ||
      !previewKey
    ) {
      throw new ForbiddenException('IPTV preview is disabled');
    }
    const expectedHash = createHash('sha256').update(expectedKey).digest();
    const presentedHash = createHash('sha256').update(previewKey).digest();
    if (!timingSafeEqual(expectedHash, presentedHash)) {
      throw new ForbiddenException('IPTV preview is disabled');
    }
  }

  private async fetchBoundedXtreamPreview(
    credential: Extract<IptvCredential, { type: 'xtream' }>,
  ) {
    const cacheKey = createHash('sha256')
      .update(canonicalizeCredential(credential))
      .digest('hex');
    const cached = this.previewCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.snapshot;
    const snapshot = this.boundSnapshot(
      await this.xtream.fetchPreviewCatalog(credential, 150),
    );
    if (this.previewCache.size >= 20) this.previewCache.clear();
    this.previewCache.set(cacheKey, {
      expiresAt: Date.now() + 5 * 60_000,
      snapshot,
    });
    return snapshot;
  }

  private boundSnapshot(snapshot: CatalogSnapshot): CatalogSnapshot {
    const items = (['live', 'vod', 'series'] as const).flatMap((kind) =>
      snapshot.items.filter((item) => item.kind === kind).slice(0, 150),
    );
    return {
      ...snapshot,
      items,
      offset: 0,
      limit: 150,
      total: items.length,
      hasMore: (['live', 'vod', 'series'] as const).some(
        (kind) => items.filter((item) => item.kind === kind).length === 150,
      ),
    };
  }

  private assertSeriesId(seriesId: string): void {
    if (!/^\d+$/.test(seriesId)) {
      throw new BadRequestException('Invalid series identifier');
    }
  }

  private assertStreamId(streamId: string): void {
    if (!/^\d+$/.test(streamId)) {
      throw new BadRequestException('Invalid stream identifier');
    }
  }
}
