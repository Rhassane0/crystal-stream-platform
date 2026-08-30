import { createInterface } from 'node:readline/promises';
import { stdin as input } from 'node:process';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.service';
import { CredentialVaultService } from '../iptv/credential-vault.service';
import { XtreamProviderAdapter } from '../iptv/xtream-provider.adapter';
import { CredentialCryptoService } from '../iptv/security/credential-crypto.service';

async function readCredential() {
  if (
    process.env.IMPORT_IPTV_HOST &&
    process.env.IMPORT_IPTV_USERNAME &&
    process.env.IMPORT_IPTV_PASSWORD
  ) {
    return {
      type: 'xtream',
      host: process.env.IMPORT_IPTV_HOST,
      username: process.env.IMPORT_IPTV_USERNAME,
      password: process.env.IMPORT_IPTV_PASSWORD,
    };
  }

  const lines = createInterface({ input, terminal: false });
  for await (const line of lines) {
    lines.close();
    return JSON.parse(line) as unknown;
  }
  throw new Error('Credential input is required');
}

async function main() {
  if (process.env.ALLOW_STAGING_CREDENTIAL_IMPORT !== 'true') {
    throw new Error('Staging credential import is not enabled');
  }

  const config = new ConfigService();
  const database = new DatabaseService(config);
  try {
    const crypto = new CredentialCryptoService(config);
    const vault = new CredentialVaultService(crypto);
    const sealed = vault.seal(await readCredential());
    if (sealed.sourceType !== 'xtream') {
      throw new Error('Only Xtream staging credentials can be imported');
    }

    const credential = vault.open(sealed);
    if (credential.type !== 'xtream') {
      throw new Error('Only Xtream staging credentials can be imported');
    }
    const account = await new XtreamProviderAdapter(
      globalThis.fetch,
    ).inspectCredential(credential);
    if (!account.active || !account.expiresAt) {
      throw new Error('The provider credential is inactive or has no expiry');
    }
    if (account.expiresAt.getTime() <= Date.now() + 15 * 60 * 1000) {
      throw new Error('The provider credential expires too soon');
    }

    const stored = await database.withTransaction(async (client) => {
      const provider = await client.query<{ id: string }>(
        `insert into app_private.iptv_providers
           (code, name, adapter_type, is_active)
         values ('staging_test_provider',
                 'Authorized staging IPTV test provider', 'xtream', true)
         on conflict (code) do update
           set is_active = true, updated_at = now()
         returning id`,
      );
      return client.query<{ id: string }>(
        `insert into app_private.iptv_credentials
           (provider_id, source_type, status, credential_fingerprint,
            encrypted_payload_ciphertext, encrypted_payload_iv,
            encrypted_payload_auth_tag, encryption_key_version,
            username_hint, host_hint, provider_expires_at, metadata)
         values ($1, $2, 'available', $3, $4, $5, $6, $7, $8, $9, $10,
                 '{"staging_test":true,"customer_credentials_disclosed":false,"imported_by":"staging_operation"}'::jsonb)
         on conflict (credential_fingerprint) do update
           set encrypted_payload_ciphertext = excluded.encrypted_payload_ciphertext,
               encrypted_payload_iv = excluded.encrypted_payload_iv,
               encrypted_payload_auth_tag = excluded.encrypted_payload_auth_tag,
               encryption_key_version = excluded.encryption_key_version,
               username_hint = excluded.username_hint,
               host_hint = excluded.host_hint,
               provider_expires_at = excluded.provider_expires_at,
               updated_at = now()
         where app_private.iptv_credentials.status = 'available'
            or (app_private.iptv_credentials.status = 'reserved'
                and app_private.iptv_credentials.reserved_until <= now())
         returning id`,
        [
          provider.rows[0].id,
          sealed.sourceType,
          sealed.fingerprint,
          sealed.ciphertext,
          sealed.iv,
          sealed.authTag,
          sealed.keyVersion,
          sealed.usernameHint,
          sealed.hostHint,
          account.expiresAt,
        ],
      );
    });

    if (!stored.rows[0]) {
      throw new Error('The credential is already assigned');
    }
    process.stdout.write(
      `${JSON.stringify({
        status: 'stored',
        expiresAt: account.expiresAt.toISOString(),
        maxConnections: account.maxConnections ?? null,
      })}\n`,
    );
  } finally {
    await database.onModuleDestroy();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : 'Credential import failed'}\n`,
  );
  process.exitCode = 1;
});
