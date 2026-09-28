import { HttpException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { PlayerSession } from '../sessions/player-session-store.service';
import { PlayerSessionStore } from '../sessions/player-session-store.service';
import { CatalogStoreService } from './catalog-store.service';
import type { CatalogItem, CatalogRails } from './domain/catalog';
import { ViewingProgressDto } from './iptv.dto';

@Injectable()
export class ContentDiscoveryService {
  constructor(
    private readonly database: DatabaseService,
    private readonly store: CatalogStoreService,
    private readonly sessions: PlayerSessionStore,
  ) {}

  async getRails(
    session: PlayerSession,
    catalogItems: CatalogItem[] = [],
  ): Promise<CatalogRails> {
    const history = await this.database.query<{ exists: boolean }>(
      `select exists(
         select 1 from app_private.content_viewing_events
          where subscription_id = $1 and user_id = $2
       ) as exists`,
      [session.subscriptionId, session.accountId],
    );
    if (!history.rows[0]?.exists) return this.coldRails(catalogItems);

    // Keep ranking queries sequential. A serverless instance intentionally has
    // a small database pool; running four aggregate rankings plus cover lookup
    // concurrently made queued queries hit the pool connection timeout.
    const trending = await this.store.getRankedItems(
      session.subscriptionId,
      'trending',
      session.accountId,
    );
    const latest = await this.store.getRankedItems(
      session.subscriptionId,
      'latest',
      session.accountId,
    );
    const recommended = await this.store.getRankedItems(
      session.subscriptionId,
      'recommended',
      session.accountId,
    );
    const popularLive = await this.store.getRankedItems(
      session.subscriptionId,
      'popular_live',
      session.accountId,
    );
    const diverseTrending = this.diversify(trending);
    return {
      trending: diverseTrending,
      latest,
      recommended:
        recommended.length > 0 ? this.diversify(recommended) : diverseTrending,
      popularLive,
    };
  }

  private coldRails(items: CatalogItem[]): CatalogRails {
    const onDemand = items.filter((item) => item.kind !== 'live').slice(0, 30);
    const popularLive = items
      .filter((item) => item.kind === 'live')
      .slice(0, 30);
    const trending = this.diversify(onDemand);
    return {
      trending,
      latest: [...onDemand].reverse(),
      recommended: trending,
      popularLive,
    };
  }

  private diversify(items: CatalogItem[]): CatalogItem[] {
    const selected: CatalogItem[] = [];
    const deferred: CatalogItem[] = [];
    const categoryCounts = new Map<string, number>();
    const kindCounts = new Map<string, number>();
    for (const item of items) {
      const category = item.categoryId || 'uncategorized';
      const categoryCount = categoryCounts.get(category) || 0;
      const kindCount = kindCounts.get(item.kind) || 0;
      if (categoryCount >= 2 || (selected.length < 8 && kindCount >= 5)) {
        deferred.push(item);
        continue;
      }
      selected.push(item);
      categoryCounts.set(category, categoryCount + 1);
      kindCounts.set(item.kind, kindCount + 1);
    }
    return [...selected, ...deferred];
  }

  async record(
    session: PlayerSession,
    input: ViewingProgressDto,
  ): Promise<void> {
    const allowed = await this.sessions.consumeRateLimit(
      'viewing-progress',
      session.deviceId,
      240,
      60 * 60,
    );
    if (!allowed)
      throw new HttpException(
        'Viewing updates are temporarily rate limited',
        429,
      );
    const completed = Boolean(
      input.completed &&
      input.durationMs &&
      input.positionMs >= input.durationMs * 0.9,
    );
    await this.database.query(
      `insert into app_private.content_viewing_events
         (event_id, user_id, device_id, subscription_id, kind, item_id, started,
          watch_seconds, position_ms, duration_ms, completed, platform)
       select $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12
       where exists (
         select 1 from app_private.catalog_items i
         join app_private.catalog_snapshots s
           on s.subscription_id = i.subscription_id and s.generation_id = i.generation_id
         where i.subscription_id = $4 and i.kind = $5 and i.item_id = $6
       )
       on conflict (event_id) do nothing`,
      [
        input.eventId,
        session.accountId,
        session.deviceId,
        session.subscriptionId,
        input.kind,
        input.itemId,
        input.started,
        input.watchSeconds,
        input.positionMs,
        input.durationMs ?? null,
        completed,
        input.platform,
      ],
    );
  }
}
