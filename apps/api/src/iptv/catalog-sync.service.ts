import { Injectable } from '@nestjs/common';
import { PlayerSession } from '../sessions/player-session-store.service';
import { CatalogCacheService } from './catalog-cache.service';
import { CatalogService } from './catalog.service';

@Injectable()
export class CatalogSyncService {
  constructor(
    private readonly catalog: CatalogService,
    private readonly cache: CatalogCacheService,
  ) {}

  async refresh(session: PlayerSession) {
    const result = await this.cache.withRefreshLock(
      session.subscriptionId,
      () => this.catalog.refreshCatalog(session),
    );
    return result ?? this.cache.getFresh(session.subscriptionId);
  }

  health(subscriptionId: string) {
    return this.cache.getHealth(subscriptionId);
  }
}
