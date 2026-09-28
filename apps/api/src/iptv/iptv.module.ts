import { Module } from '@nestjs/common';
import { SessionsModule } from '../sessions/sessions.module';
import { CatalogService } from './catalog.service';
import { CredentialVaultService } from './credential-vault.service';
import { CredentialCryptoService } from './security/credential-crypto.service';
import {
  XTREAM_FETCHER,
  XtreamProviderAdapter,
} from './xtream-provider.adapter';
import { IptvController } from './iptv.controller';
import { M3U_FETCHER, M3uProviderAdapter } from './m3u-provider.adapter';
import { CatalogCacheService } from './catalog-cache.service';
import { CatalogSyncService } from './catalog-sync.service';
import { CatalogQueueService } from './catalog-queue.service';
import { CatalogWorkerService } from './catalog-worker.service';
import { CatalogSyncRunService } from './catalog-sync-run.service';
import { ProviderCircuitBreakerService } from './provider-circuit-breaker.service';
import { ProviderUrlPolicyService } from './provider-url-policy.service';
import { ProviderBulkheadService } from './provider-bulkhead.service';
import { CatalogStoreService } from './catalog-store.service';
import { ContentDiscoveryService } from './content-discovery.service';
import { Neo4kPanelClient } from './neo4k-panel.client';

@Module({
  imports: [SessionsModule],
  controllers: [IptvController],
  providers: [
    CredentialCryptoService,
    CredentialVaultService,
    CatalogService,
    XtreamProviderAdapter,
    M3uProviderAdapter,
    CatalogCacheService,
    CatalogSyncService,
    CatalogQueueService,
    CatalogWorkerService,
    CatalogSyncRunService,
    ProviderCircuitBreakerService,
    ProviderUrlPolicyService,
    ProviderBulkheadService,
    CatalogStoreService,
    ContentDiscoveryService,
    Neo4kPanelClient,
    { provide: XTREAM_FETCHER, useValue: globalThis.fetch },
    { provide: M3U_FETCHER, useValue: globalThis.fetch },
  ],
  exports: [
    CredentialCryptoService,
    CredentialVaultService,
    XtreamProviderAdapter,
    M3uProviderAdapter,
    CatalogSyncService,
    CatalogQueueService,
    CatalogSyncRunService,
    Neo4kPanelClient,
  ],
})
export class IptvModule {}
