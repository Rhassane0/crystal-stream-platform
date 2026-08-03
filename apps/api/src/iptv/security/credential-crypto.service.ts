import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface EncryptedValue {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
  keyVersion: number;
}

@Injectable()
export class CredentialCryptoService {
  constructor(private readonly config: ConfigService) {}

  encrypt(plaintext: string, purpose: string): EncryptedValue {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    cipher.setAAD(Buffer.from(purpose, 'utf8'));
    const ciphertext = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);

    return {
      ciphertext,
      iv,
      authTag: cipher.getAuthTag(),
      keyVersion: 1,
    };
  }

  decrypt(value: EncryptedValue, purpose: string): string {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey(),
      value.iv,
    );
    decipher.setAAD(Buffer.from(purpose, 'utf8'));
    decipher.setAuthTag(value.authTag);
    return Buffer.concat([
      decipher.update(value.ciphertext),
      decipher.final(),
    ]).toString('utf8');
  }

  fingerprint(canonicalCredential: string): Buffer {
    return createHmac('sha256', this.fingerprintKey())
      .update(canonicalCredential, 'utf8')
      .digest();
  }

  hashRedemptionCode(code: string): Buffer {
    return createHash('sha256')
      .update(this.normalizeRedemptionCode(code), 'utf8')
      .digest();
  }

  generateRedemptionCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const random = randomBytes(16);
    const characters = Array.from(
      random,
      (byte) => alphabet[byte % alphabet.length],
    );
    return characters
      .join('')
      .match(/.{1,4}/g)!
      .join('-');
  }

  normalizeRedemptionCode(code: string): string {
    return code.toUpperCase().replace(/[^A-Z2-9]/g, '');
  }

  private encryptionKey(): Buffer {
    return this.readKey('IPTV_ENCRYPTION_KEY');
  }

  private fingerprintKey(): Buffer {
    return this.readKey('IPTV_FINGERPRINT_KEY');
  }

  private readKey(
    name: 'IPTV_ENCRYPTION_KEY' | 'IPTV_FINGERPRINT_KEY',
  ): Buffer {
    const encoded = this.config.get<string>(name);
    if (!encoded) {
      throw new Error(
        `${name} must be configured before handling IPTV credentials`,
      );
    }

    const key = Buffer.from(encoded, 'base64');
    if (key.length !== 32) {
      throw new Error(`${name} must be a base64-encoded 32-byte key`);
    }
    return key;
  }
}
