import { ConfigService } from '@nestjs/config';
import { CredentialCryptoService } from './credential-crypto.service';

describe('CredentialCryptoService', () => {
  const encryptionKey = Buffer.alloc(32, 7).toString('base64');
  const fingerprintKey = Buffer.alloc(32, 9).toString('base64');
  const service = new CredentialCryptoService(
    new ConfigService({
      IPTV_ENCRYPTION_KEY: encryptionKey,
      IPTV_FINGERPRINT_KEY: fingerprintKey,
    }),
  );

  it('round-trips encrypted values without storing plaintext', () => {
    const plaintext = 'https://example.com|get-me|secret';
    const encrypted = service.encrypt(plaintext, 'test:v1');

    expect(encrypted.ciphertext.toString('utf8')).not.toContain('secret');
    expect(service.decrypt(encrypted, 'test:v1')).toBe(plaintext);
  });

  it('binds encrypted data to its purpose', () => {
    const encrypted = service.encrypt('secret', 'credential:v1');
    expect(() => service.decrypt(encrypted, 'notification:v1')).toThrow();
  });

  it('normalizes redemption codes before hashing', () => {
    expect(service.hashRedemptionCode('ABCD-2345')).toEqual(
      service.hashRedemptionCode('abcd 2345'),
    );
  });

  it('generates non-ambiguous grouped redemption codes', () => {
    expect(service.generateRedemptionCode()).toMatch(
      /^[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){3}$/,
    );
  });
});
