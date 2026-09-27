import { ConfigService } from '@nestjs/config';
import { CatalogService } from './catalog.service';
import { CredentialVaultService } from './credential-vault.service';
import { CredentialCryptoService } from './security/credential-crypto.service';

describe('CatalogService', () => {
  it('returns a retryable preparing response instead of synchronously contacting a provider when request refresh is disabled', async () => {
    const xtream = { fetchCatalog: jest.fn() };
    const service = new CatalogService(
      { query: jest.fn() } as never,
      { open: jest.fn() } as never,
      xtream as never,
      { fetchCatalog: jest.fn() } as never,
      {
        getFresh: jest.fn().mockResolvedValue(null),
        getStale: jest.fn().mockResolvedValue(null),
      } as never,
      { getIndex: jest.fn().mockResolvedValue(null) } as never,
      { run: jest.fn() } as never,
      { record: jest.fn() } as never,
      new ConfigService({ CATALOG_REQUEST_REFRESH_ENABLED: 'false' }),
    );

    await expect(
      service.getCatalog({
        accountId: '10000000-0000-4000-8000-000000000001',
        deviceId: '30000000-0000-4000-8000-000000000001',
        subscriptionId: '20000000-0000-4000-8000-000000000001',
        expiresAt: new Date(Date.now() + 60_000),
      }),
    ).rejects.toMatchObject({ status: 202 });
    expect(xtream.fetchCatalog).not.toHaveBeenCalled();
  });

  it('gives every package a cover from the stored catalog, falling back to snapshot titles', async () => {
    const getCategoryCovers = jest
      .fn()
      .mockResolvedValue(
        new Map([['vod:1', 'https://img.example/stored.jpg']]),
      );
    const service = new CatalogService(
      { query: jest.fn() } as never,
      { open: jest.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      { getCategoryCovers } as never,
      { run: jest.fn() } as never,
      { record: jest.fn() } as never,
      new ConfigService({}),
    );
    const session = {
      accountId: '10000000-0000-4000-8000-000000000001',
      deviceId: '30000000-0000-4000-8000-000000000001',
      subscriptionId: '20000000-0000-4000-8000-000000000001',
      expiresAt: new Date(Date.now() + 60_000),
    };
    const snapshot = {
      provider: 'xtream' as const,
      fetchedAt: new Date(),
      categories: [
        { id: '1', name: 'A', kind: 'vod' as const },
        { id: '2', name: 'B', kind: 'series' as const },
        { id: '3', name: 'C', kind: 'live' as const },
      ],
      items: [
        {
          id: '9',
          title: 'x',
          kind: 'series' as const,
          categoryId: '2',
          logoUrl: 'https://img.example/item.jpg',
        },
      ],
    };
    const categories = await service.withCategoryCovers(session, snapshot);
    expect(categories.map((category) => category.coverUrl)).toEqual([
      'https://img.example/stored.jpg',
      'https://img.example/item.jpg',
      undefined,
    ]);
    expect(getCategoryCovers).toHaveBeenCalledWith(session.subscriptionId);
    getCategoryCovers.mockRejectedValueOnce(new Error('db down'));
    const fallback = await service.withCategoryCovers(session, snapshot);
    expect(fallback[1].coverUrl).toBe('https://img.example/item.jpg');
  });

  it('loads a selected managed Xtream category without rebuilding the full catalog', async () => {
    const credential = {
      type: 'xtream' as const,
      host: 'https://provider.example',
      username: 'catalog-user',
      password: 'catalog-password',
    };
    const vault = { open: jest.fn().mockReturnValue(credential) };
    const database = {
      query: jest.fn().mockResolvedValue({
        rows: [
          {
            encrypted_payload_ciphertext: Buffer.alloc(1),
            encrypted_payload_iv: Buffer.alloc(1),
            encrypted_payload_auth_tag: Buffer.alloc(1),
            encryption_key_version: 1,
            source_type: 'xtream',
            metadata: {},
          },
        ],
      }),
    };
    const page = { provider: 'xtream', items: [], total: 0 };
    const xtream = {
      fetchCatalog: jest.fn(),
      fetchCatalogPage: jest.fn().mockResolvedValue(page),
    };
    const service = new CatalogService(
      database as never,
      vault as never,
      xtream as never,
      { fetchCatalog: jest.fn() } as never,
      {
        getFresh: jest.fn(),
        getPage: jest.fn().mockResolvedValue(null),
        setPage: jest.fn(),
      } as never,
      {
        getIndex: jest.fn(),
        getPage: jest.fn().mockResolvedValue(null),
      } as never,
      {
        run: jest.fn((_url: string, operation: () => unknown) => operation()),
      } as never,
      { record: jest.fn() } as never,
      new ConfigService(),
    );
    const session = {
      accountId: '10000000-0000-4000-8000-000000000001',
      deviceId: '30000000-0000-4000-8000-000000000001',
      subscriptionId: '20000000-0000-4000-8000-000000000001',
      expiresAt: new Date(Date.now() + 60_000),
    };

    await expect(
      service.getCatalogPage(session, 'live', 'sports', 0, 100),
    ).resolves.toBe(page);
    expect(xtream.fetchCatalogPage).toHaveBeenCalledWith(
      credential,
      'live',
      'sports',
      0,
      100,
    );
    expect(xtream.fetchCatalog).not.toHaveBeenCalled();
  });

  it('scopes catalog credentials to the player session subscription and user', async () => {
    const crypto = new CredentialCryptoService(
      new ConfigService({
        IPTV_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
        IPTV_FINGERPRINT_KEY: Buffer.alloc(32, 2).toString('base64'),
      }),
    );
    const vault = new CredentialVaultService(crypto);
    const sealed = vault.seal({
      type: 'xtream',
      host: 'https://provider.example',
      username: 'catalog-user',
      password: 'catalog-password',
    });
    const database = {
      query: jest.fn().mockResolvedValue({
        rows: [
          {
            encrypted_payload_ciphertext: sealed.ciphertext,
            encrypted_payload_iv: sealed.iv,
            encrypted_payload_auth_tag: sealed.authTag,
            encryption_key_version: sealed.keyVersion,
            source_type: 'xtream',
            metadata: {},
          },
        ],
      }),
    };
    const xtream = {
      fetchCatalog: jest.fn().mockResolvedValue({ provider: 'xtream' }),
    };
    const m3u = { fetchCatalog: jest.fn() };
    const cache = {
      getFresh: jest.fn().mockResolvedValue(null),
      set: jest.fn(),
      getStale: jest.fn(),
      withRefreshLock: jest.fn((_id: string, operation: () => unknown) =>
        operation(),
      ),
      recordSuccess: jest.fn(),
      recordFailure: jest.fn(),
    };
    const service = new CatalogService(
      database as never,
      vault,
      xtream as never,
      m3u as never,
      cache as never,
      {
        getIndex: jest.fn().mockResolvedValue(null),
        getPage: jest.fn(),
        replace: jest.fn(),
      } as never,
      {
        run: jest.fn((_url: string, operation: () => unknown) => operation()),
      } as never,
      { record: jest.fn() } as never,
      new ConfigService(),
    );

    await expect(
      service.getCatalog({
        accountId: '10000000-0000-4000-8000-000000000001',
        deviceId: '30000000-0000-4000-8000-000000000001',
        subscriptionId: '20000000-0000-4000-8000-000000000001',
        expiresAt: new Date(Date.now() + 60_000),
      }),
    ).resolves.toEqual({ provider: 'xtream' });
    expect(database.query).toHaveBeenCalledWith(
      expect.stringContaining('s.id = $1'),
      expect.arrayContaining([
        '20000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000001',
      ]),
    );
    expect(xtream.fetchCatalog).toHaveBeenCalledWith({
      type: 'xtream',
      host: 'https://provider.example',
      username: 'catalog-user',
      password: 'catalog-password',
    });
  });

  it('returns a deterministic catalog for an explicit local never-contact fixture', async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    const vault = { open: jest.fn() };
    const database = {
      query: jest.fn().mockResolvedValue({
        rows: [
          {
            encrypted_payload_ciphertext: Buffer.alloc(32),
            encrypted_payload_iv: Buffer.alloc(12),
            encrypted_payload_auth_tag: Buffer.alloc(16),
            encryption_key_version: 1,
            source_type: 'xtream',
            metadata: { fake: true, never_contact: true },
          },
        ],
      }),
    };
    const xtream = { fetchCatalog: jest.fn() };
    const m3u = { fetchCatalog: jest.fn() };
    const cache = {
      getFresh: jest.fn().mockResolvedValue(null),
      set: jest.fn(),
      getStale: jest.fn(),
      withRefreshLock: jest.fn((_id: string, operation: () => unknown) =>
        operation(),
      ),
      recordSuccess: jest.fn(),
      recordFailure: jest.fn(),
    };
    const service = new CatalogService(
      database as never,
      vault as never,
      xtream as never,
      m3u as never,
      cache as never,
      {
        getIndex: jest.fn().mockResolvedValue(null),
        getPage: jest.fn(),
        replace: jest.fn(),
      } as never,
      {
        run: jest.fn((_url: string, operation: () => unknown) => operation()),
      } as never,
      { record: jest.fn() } as never,
      new ConfigService(),
    );

    try {
      const catalog = await service.getCatalog({
        accountId: '10000000-0000-4000-8000-000000000001',
        deviceId: '30000000-0000-4000-8000-000000000001',
        subscriptionId: '20000000-0000-4000-8000-000000000001',
        expiresAt: new Date(Date.now() + 60_000),
      });
      expect(catalog).toMatchObject({
        provider: 'xtream',
        total: 3,
        hasMore: false,
      });
      expect(catalog.items).toHaveLength(3);
      expect(vault.open).not.toHaveBeenCalled();
      expect(xtream.fetchCatalog).not.toHaveBeenCalled();
      expect(cache.set).toHaveBeenCalledWith(
        '20000000-0000-4000-8000-000000000001',
        catalog,
      );
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
    }
  });
});
