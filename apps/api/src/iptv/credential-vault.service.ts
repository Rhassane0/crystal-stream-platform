import { Injectable } from '@nestjs/common';
import {
  canonicalizeCredential,
  IptvCredential,
  iptvCredentialSchema,
} from './domain/credential';
import {
  CredentialCryptoService,
  EncryptedValue,
} from './security/credential-crypto.service';

export interface VaultedCredential extends EncryptedValue {
  fingerprint: Buffer;
  sourceType: IptvCredential['type'];
  hostHint?: string;
  usernameHint?: string;
}

@Injectable()
export class CredentialVaultService {
  constructor(private readonly crypto: CredentialCryptoService) {}

  seal(input: unknown): VaultedCredential {
    const credential = iptvCredentialSchema.parse(input);
    const canonical = canonicalizeCredential(credential);
    const encrypted = this.crypto.encrypt(canonical, 'iptv-credential:v1');

    return {
      ...encrypted,
      fingerprint: this.crypto.fingerprint(canonical),
      sourceType: credential.type,
      hostHint:
        credential.type === 'xtream'
          ? new URL(credential.host).hostname
          : new URL(credential.url).hostname,
      usernameHint:
        credential.type === 'xtream'
          ? credential.username.slice(-4).padStart(4, '*')
          : undefined,
    };
  }

  open(value: EncryptedValue): IptvCredential {
    const plaintext = this.crypto.decrypt(value, 'iptv-credential:v1');
    return iptvCredentialSchema.parse(JSON.parse(plaintext));
  }
}
