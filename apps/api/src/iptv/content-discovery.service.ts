import { HttpException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { PlayerSession } from '../sessions/player-session-store.service';
import { PlayerSessionStore } from '../sessions/player-session-store.service';
import { CatalogStoreService } from './catalog-store.service';
import { CatalogRails } from './domain/catalog';
import { ViewingProgressDto } from './iptv.dto';

@Injectable()
export class ContentDiscoveryService {
  constructor(
    private readonly database: DatabaseService,
    private readonly store: CatalogStoreService,
    private readonly sessions: PlayerSessionStore,
  ) {}

  async getRails(session: PlayerSession): Promise<CatalogRails> {
    const [trending, latest, recommended] = await Promise.all([
      this.store.getRankedItems(
        session.subscriptionId,
        'trending',
        session.accountId,
      ),
      this.store.getRankedItems(
        session.subscriptionId,
        'latest',
        session.accountId,
      ),
      this.store.getRankedItems(
        session.subscriptionId,
        'recommended',
        session.accountId,
      ),
    ]);
    return {
      trending,
      latest,
      recommended: recommended.length > 0 ? recommended : trending,
    };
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
