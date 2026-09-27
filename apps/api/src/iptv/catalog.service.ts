import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.service';
import { PlayerSession } from '../sessions/player-session-store.service';
import { CredentialVaultService } from './credential-vault.service';
import { CatalogSnapshot, ChannelEpg, SeriesDetail } from './domain/catalog';
import { IptvCredential, xtreamCredentialFromM3u } from './domain/credential';
import { XtreamProviderAdapter } from './xtream-provider.adapter';
import { M3uProviderAdapter } from './m3u-provider.adapter';
import { CatalogCacheService } from './catalog-cache.service';
import { CatalogStoreService } from './catalog-store.service';
import { ProviderBulkheadService } from './provider-bulkhead.service';
import { PerformanceTelemetryService } from '../observability/performance-telemetry.service';

interface CredentialRow {
  encrypted_payload_ciphertext: Buffer;
  encrypted_payload_iv: Buffer;
  encrypted_payload_auth_tag: Buffer;
  encryption_key_version: number;
  source_type: IptvCredential['type'];
  metadata: unknown;
}

@Injectable()
export class CatalogService {
  constructor(
    private readonly database: DatabaseService,
    private readonly vault: CredentialVaultService,
    private readonly xtream: XtreamProviderAdapter,
    private readonly m3u: M3uProviderAdapter,
    private readonly cache: CatalogCacheService,
    private readonly store: CatalogStoreService,
    private readonly bulkhead: ProviderBulkheadService,
    private readonly telemetry: PerformanceTelemetryService,
    private readonly config: ConfigService,
  ) {}

  /** The snapshot's categories with a cover each: from the stored catalog
      when there is one, else from the titles the snapshot carries. A cover
      lookup failure never fails the Home load. */
  async withCategoryCovers(
    session: PlayerSession,
    snapshot: CatalogSnapshot,
  ): Promise<CatalogSnapshot['categories']> {
    const covers = await this.store
      .getCategoryCovers(session.subscriptionId)
      .catch(() => new Map<string, string>());
    for (const item of snapshot.items) {
      const key = item.kind + ':' + item.categoryId;
      if (item.categoryId && item.logoUrl && !covers.has(key))
        covers.set(key, item.logoUrl);
    }
    return snapshot.categories.map((category) => {
      const coverUrl =
        category.coverUrl ?? covers.get(category.kind + ':' + category.id);
      return coverUrl ? { ...category, coverUrl } : category;
    });
  }

  async getCatalog(session: PlayerSession): Promise<CatalogSnapshot> {
    const fresh = await this.cache.getFresh(session.subscriptionId);
    if (fresh) return fresh;
    const durable = await this.store.getIndex(session.subscriptionId);
    if (durable) return durable;
    const stale = await this.cache.getStale(session.subscriptionId);
    if (stale) return stale;
    if (
      this.config.get<string>('CATALOG_REQUEST_REFRESH_ENABLED') === 'false'
    ) {
      await this.telemetry.record('home_load', 0, 'preparing');
      throw new HttpException(
        { status: 'preparing', retryAfterSeconds: 3 },
        HttpStatus.ACCEPTED,
      );
    }
    const refreshed = await this.cache.withRefreshLock(
      session.subscriptionId,
      () => this.refreshCatalog(session),
    );
    if (refreshed) return refreshed;
    const fallback =
      (await this.store.getIndex(session.subscriptionId)) ??
      (await this.cache.getStale(session.subscriptionId));
    if (fallback) return fallback;
    throw new HttpException(
      { status: 'preparing', retryAfterSeconds: 3 },
      HttpStatus.ACCEPTED,
    );
  }

  async getCatalogPage(
    session: PlayerSession,
    kind: CatalogSnapshot['items'][number]['kind'],
    categoryId: string,
    offset: number,
    limit: number,
  ): Promise<CatalogSnapshot> {
    const cached = await this.cache.getPage(
      session.subscriptionId,
      kind,
      categoryId,
      offset,
      limit,
    );
    if (cached) return cached;
    const durable = await this.store.getPage(
      session.subscriptionId,
      kind,
      categoryId,
      offset,
      limit,
    );
    if (durable) {
      await this.cache.setPage(
        session.subscriptionId,
        kind,
        categoryId,
        durable,
      );
      return durable;
    }
    const credential = await this.loadCredential(session);
    const xtreamCredential =
      credential?.type === 'm3u'
        ? xtreamCredentialFromM3u(credential)
        : credential?.type === 'xtream'
          ? credential
          : undefined;
    if (xtreamCredential) {
      const page = await this.bulkhead.run(xtreamCredential.host, () =>
        this.xtream.fetchCatalogPage(
          xtreamCredential,
          kind,
          categoryId,
          offset,
          limit,
        ),
      );
      await this.cache.setPage(session.subscriptionId, kind, categoryId, page);
      return page;
    }

    const catalog = await this.getCatalog(session);
    const matching = catalog.items.filter(
      (item) => item.kind === kind && item.categoryId === categoryId,
    );
    const page = {
      ...catalog,
      categories: catalog.categories.filter(
        (category) => category.kind === kind && category.id === categoryId,
      ),
      items: matching.slice(offset, offset + limit),
      offset,
      limit,
      total: matching.length,
      hasMore: offset + limit < matching.length,
    };
    await this.cache.setPage(session.subscriptionId, kind, categoryId, page);
    return page;
  }

  async refreshCatalog(session: PlayerSession): Promise<CatalogSnapshot> {
    const credential = await this.loadCredential(session);
    const started = Date.now();
    try {
      if (!credential) {
        const snapshot = this.localFixtureCatalog();
        await Promise.all([
          this.cache.set(session.subscriptionId, snapshot),
          this.store.replace(session.subscriptionId, snapshot),
        ]);
        this.cache.recordSuccess(session.subscriptionId);
        return snapshot;
      }
      const m3uXtreamCredential =
        credential.type === 'm3u'
          ? xtreamCredentialFromM3u(credential)
          : undefined;
      const providerUrl =
        credential.type === 'xtream' ? credential.host : credential.url;
      const snapshot = await this.bulkhead.run(providerUrl, () =>
        m3uXtreamCredential
          ? this.xtream.fetchCatalog(m3uXtreamCredential)
          : credential.type === 'm3u'
            ? this.m3u.fetchCatalog(credential)
            : credential.type === 'xtream'
              ? this.xtream.fetchCatalog(credential)
              : (() => {
                  throw new NotFoundException(
                    `${credential.type} catalog adapter is not implemented yet`,
                  );
                })(),
      );
      await Promise.all([
        this.cache.set(session.subscriptionId, snapshot),
        this.store.replace(session.subscriptionId, snapshot),
      ]);
      this.cache.recordSuccess(session.subscriptionId);
      await this.telemetry.record(
        'catalog_sync',
        Date.now() - started,
        'success',
        { provider: snapshot.provider },
      );
      return snapshot;
    } catch (error) {
      this.cache.recordFailure(session.subscriptionId);
      await this.telemetry.record(
        'catalog_sync',
        Date.now() - started,
        'failure',
      );
      throw error;
    }
  }

  async getSeriesDetail(
    session: PlayerSession,
    seriesId: string,
  ): Promise<SeriesDetail> {
    const credential = await this.loadCredential(session);
    if (!credential) return { seriesId, episodes: [] };
    const xtreamCredential =
      credential.type === 'm3u'
        ? xtreamCredentialFromM3u(credential)
        : credential.type === 'xtream'
          ? credential
          : undefined;
    if (!xtreamCredential) {
      throw new NotFoundException('Series details require an Xtream source');
    }
    return this.xtream.fetchSeriesDetail(xtreamCredential, seriesId);
  }

  async getChannelEpg(
    session: PlayerSession,
    streamId: string,
  ): Promise<ChannelEpg> {
    const credential = await this.loadCredential(session);
    if (!credential) return { streamId, programmes: [] };
    const xtreamCredential =
      credential.type === 'm3u'
        ? xtreamCredentialFromM3u(credential)
        : credential.type === 'xtream'
          ? credential
          : undefined;
    if (!xtreamCredential) {
      return { streamId, programmes: [] };
    }
    return this.xtream.fetchShortEpg(xtreamCredential, streamId);
  }

  private async loadCredential(
    session: PlayerSession,
  ): Promise<IptvCredential | null> {
    const result = await this.database.query<CredentialRow>(
      `select c.encrypted_payload_ciphertext,
              c.encrypted_payload_iv,
              c.encrypted_payload_auth_tag,
              c.encryption_key_version,
              c.source_type,
              c.metadata
         from app_private.subscriptions s
         join app_private.iptv_credentials c on c.id = s.credential_id
        where s.id = $1
          and s.user_id = $2
          and s.status = 'active'
          and s.starts_at <= now()
          and s.ends_at > now()
          and c.status in ('assigned', 'active')
          and (c.provider_expires_at is null or c.provider_expires_at > now())`,
      [session.subscriptionId, session.accountId],
    );
    const row = result.rows[0];
    if (!row) throw new NotFoundException('Active IPTV subscription not found');

    if (this.isLocalNeverContactFixture(row.metadata)) return null;

    return this.vault.open({
      ciphertext: row.encrypted_payload_ciphertext,
      iv: row.encrypted_payload_iv,
      authTag: row.encrypted_payload_auth_tag,
      keyVersion: row.encryption_key_version,
    });
  }

  private isLocalNeverContactFixture(metadata: unknown): boolean {
    if (
      process.env.NODE_ENV === 'production' ||
      !metadata ||
      typeof metadata !== 'object'
    ) {
      return false;
    }
    const fixture = metadata as Record<string, unknown>;
    return fixture.fake === true && fixture.never_contact === true;
  }

  private localFixtureCatalog(): CatalogSnapshot {
    const categories = [
      {
        id: 'local-live',
        name: 'Local demo live',
        kind: 'live' as const,
        itemCount: 1,
      },
      {
        id: 'local-movies',
        name: 'Local demo movies',
        kind: 'vod' as const,
        itemCount: 1,
      },
      {
        id: 'local-series',
        name: 'Local demo series',
        kind: 'series' as const,
        itemCount: 1,
      },
    ];
    const items = [
      {
        id: 'local-live-1',
        title: 'Activation test channel',
        kind: 'live' as const,
        categoryId: 'local-live',
        description: 'Local activation fixture; no provider is contacted.',
      },
      {
        id: 'local-vod-1',
        title: 'Activation test movie',
        kind: 'vod' as const,
        categoryId: 'local-movies',
        description: 'Local activation fixture; no provider is contacted.',
      },
      {
        id: 'local-series-1',
        title: 'Activation test series',
        kind: 'series' as const,
        categoryId: 'local-series',
        description: 'Local activation fixture; no provider is contacted.',
      },
    ];
    return {
      provider: 'xtream',
      fetchedAt: new Date(),
      categories,
      items,
      offset: 0,
      limit: items.length,
      total: items.length,
      hasMore: false,
    };
  }
}
