import { ConfigService } from '@nestjs/config';
import { CredentialVaultService } from './credential-vault.service';
import { CredentialCryptoService } from './security/credential-crypto.service';

describe('CredentialVaultService', () => {
  const crypto = new CredentialCryptoService(
    new ConfigService({
      IPTV_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
      IPTV_FINGERPRINT_KEY: Buffer.alloc(32, 2).toString('base64'),
    }),
  );
  const vault = new CredentialVaultService(crypto);

  it('supports Xtream username, password, and host credentials', () => {
    const sealed = vault.seal({
      type: 'xtream',
      host: 'https://provider.example///',
      username: 'customer-1234',
      password: 'a-strong-secret',
    });

    expect(sealed.hostHint).toBe('provider.example');
    expect(sealed.usernameHint).toBe('1234');
    expect(vault.open(sealed)).toEqual({
      type: 'xtream',
      host: 'https://provider.example',
      username: 'customer-1234',
      password: 'a-strong-secret',
    });
  });

  it.each(['m3u', 'direct_url'] as const)(
    'supports %s URL credentials',
    (type) => {
      const sealed = vault.seal({
        type,
        url: 'https://provider.example/access/token',
      });

      expect(vault.open(sealed)).toEqual({
        type,
        url: 'https://provider.example/access/token',
      });
    },
  );

  it('rejects local file and non-HTTP sources', () => {
    expect(() =>
      vault.seal({ type: 'm3u', url: 'file:///etc/passwd' }),
    ).toThrow();
  });
});
