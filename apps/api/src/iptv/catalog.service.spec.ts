import { ConfigService } from '@nestjs/config';
import { CatalogService } from './catalog.service';
import { CredentialVaultService } from './credential-vault.service';
import { CredentialCryptoService } from './security/credential-crypto.service';

describe('CatalogService', () => {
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
});
