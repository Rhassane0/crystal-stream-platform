import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { PlayerSession } from '../sessions/player-session-store.service';
import { CredentialVaultService } from './credential-vault.service';
import { CatalogSnapshot, SeriesDetail } from './domain/catalog';
import { IptvCredential, xtreamCredentialFromM3u } from './domain/credential';
import { XtreamProviderAdapter } from './xtream-provider.adapter';
import { M3uProviderAdapter } from './m3u-provider.adapter';
import { CatalogCacheService } from './catalog-cache.service';

interface CredentialRow {
  encrypted_payload_ciphertext: Buffer;
  encrypted_payload_iv: Buffer;
  encrypted_payload_auth_tag: Buffer;
  encryption_key_version: number;
  source_type: IptvCredential['type'];
}

@Injectable()
export class CatalogService {
  constructor(
    private readonly database: DatabaseService,
    private readonly vault: CredentialVaultService,
    private readonly xtream: XtreamProviderAdapter,
    private readonly m3u: M3uProviderAdapter,
    private readonly cache: CatalogCacheService,
  ) {}

  async getCatalog(session: PlayerSession): Promise<CatalogSnapshot> {
    const fresh = await this.cache.getFresh(session.subscriptionId);
    if (fresh) return fresh;
    const refreshed = await this.cache.withRefreshLock(
      session.subscriptionId,
      () => this.refreshCatalog(session),
    );
    if (refreshed) return refreshed;
    const stale = await this.cache.getStale(session.subscriptionId);
    if (stale) return stale;
    throw new NotFoundException('Catalog refresh is already in progress');
  }

  async refreshCatalog(session: PlayerSession): Promise<CatalogSnapshot> {
    const credential = await this.loadCredential(session);
    try {
      const m3uXtreamCredential =
        credential.type === 'm3u'
          ? xtreamCredentialFromM3u(credential)
          : undefined;
      const snapshot = m3uXtreamCredential
        ? await this.xtream.fetchCatalog(m3uXtreamCredential)
        : credential.type === 'm3u'
          ? await this.m3u.fetchCatalog(credential)
          : credential.type === 'xtream'
            ? await this.xtream.fetchCatalog(credential)
            : (() => {
                throw new NotFoundException(
                  `${credential.type} catalog adapter is not implemented yet`,
                );
              })();
      await this.cache.set(session.subscriptionId, snapshot);
      this.cache.recordSuccess(session.subscriptionId);
      return snapshot;
    } catch (error) {
      this.cache.recordFailure(session.subscriptionId);
      throw error;
    }
  }

  async getSeriesDetail(
    session: PlayerSession,
    seriesId: string,
  ): Promise<SeriesDetail> {
    const credential = await this.loadCredential(session);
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

  private async loadCredential(
    session: PlayerSession,
  ): Promise<IptvCredential> {
    const result = await this.database.query<CredentialRow>(
      `select c.encrypted_payload_ciphertext,
              c.encrypted_payload_iv,
              c.encrypted_payload_auth_tag,
              c.encryption_key_version,
              c.source_type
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

    return this.vault.open({
      ciphertext: row.encrypted_payload_ciphertext,
      iv: row.encrypted_payload_iv,
      authTag: row.encrypted_payload_auth_tag,
      keyVersion: row.encryption_key_version,
    });
  }
}
