import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PlayerSessionGuard } from '../sessions/player-session.guard';
import type { PlayerAuthenticatedRequest } from '../sessions/player-session.guard';
import { CatalogService } from './catalog.service';
import { XtreamProviderAdapter } from './xtream-provider.adapter';

@Controller('device-sessions')
export class IptvController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly xtream: XtreamProviderAdapter,
  ) {}

  @Get('debug/iptv-preview')
  async getDebugPreview() {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('IPTV preview is disabled');
    }
    const host = process.env.TEST_IPTV_HOST?.replace(/\/$/, '');
    const username = process.env.TEST_IPTV_USERNAME;
    const password = process.env.TEST_IPTV_PASSWORD;
    if (!host || !username || !password) {
      throw new ForbiddenException('Test IPTV configuration is unavailable');
    }
    // This provider currently returns a non-standard error for get.php while
    // its Xtream API authenticates successfully. Both represent the same
    // subscription catalog, so the local preview uses Xtream normalization.
    const snapshot = await this.xtream.fetchPreviewCatalog({
      type: 'xtream',
      host,
      username,
      password,
    }, 150);
    const items = (['live', 'vod', 'series'] as const).flatMap((kind) =>
      snapshot.items.filter((item) => item.kind === kind).slice(0, 150),
    );
    const categoryIds = new Set(
      items.map((item) => item.categoryId).filter((id): id is string => !!id),
    );
    return {
      ...snapshot,
      categories: snapshot.categories.filter((category) =>
        categoryIds.has(category.id),
      ),
      items,
    };
  }

  @Get('catalog')
  @UseGuards(PlayerSessionGuard)
  async getCatalog(@Req() request: PlayerAuthenticatedRequest) {
    const catalog = await this.catalog.getCatalog(request.playerSession!);
    const items = (['live', 'vod', 'series'] as const).flatMap((kind) =>
      catalog.items.filter((item) => item.kind === kind).slice(0, 300),
    );
    const categoryIds = new Set(
      items.map((item) => item.categoryId).filter((id): id is string => !!id),
    );
    return {
      ...catalog,
      categories: catalog.categories.filter((category) =>
        categoryIds.has(category.id),
      ),
      items,
    };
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
}
