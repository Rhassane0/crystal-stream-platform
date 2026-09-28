import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CredentialVaultService } from '../iptv/credential-vault.service';
import { Neo4kPanelClient } from '../iptv/neo4k-panel.client';

interface MappingRow {
  plan_snapshot: { panel?: string; bouquetId?: string; months?: number };
}

@Injectable()
export class PanelProvisioningService {
  constructor(
    private readonly database: DatabaseService,
    private readonly panel: Neo4kPanelClient,
    private readonly vault: CredentialVaultService,
  ) {}

  async provisionPaidOrder(orderId: string): Promise<void> {
    const mapping = await this.database.query<MappingRow>(
      `select plan_snapshot from app_private.orders where id = $1`,
      [orderId],
    );
    const snapshot = mapping.rows[0]?.plan_snapshot;
    if (snapshot?.panel !== 'neo4k') return;
    if (
      !/^[0-9]+$/.test(snapshot.bouquetId ?? '') ||
      ![1, 3, 6, 12].includes(snapshot.months ?? 0)
    ) {
      throw new ServiceUnavailableException('Invalid panel plan snapshot');
    }

    const claimed = await this.database.withTransaction(async (client) => {
      const order = await client.query<{ status: string }>(
        `select status::text from app_private.orders where id = $1 for update`,
        [orderId],
      );
      if (
        !order.rows[0] ||
        !['paid', 'fulfilling', 'fulfilled'].includes(order.rows[0].status)
      ) {
        throw new ServiceUnavailableException(
          'Panel provisioning requires a paid order',
        );
      }
      if (order.rows[0].status === 'fulfilled') return false;
      const existing = await client.query<{ status: string }>(
        `select status from app_private.panel_provisioning_attempts where order_id = $1`,
        [orderId],
      );
      if (existing.rows[0]?.status === 'completed') return false;
      if (existing.rows[0])
        throw new ServiceUnavailableException(
          'Panel provisioning needs manual reconciliation',
        );
      await client.query(
        `insert into app_private.panel_provisioning_attempts(order_id, status)
         values ($1, 'requested')`,
        [orderId],
      );
      return true;
    });
    if (!claimed) return;

    // No automatic retry after this point: a timeout may mean the panel
    // created a billable line but the response was lost.
    try {
      const line = await this.panel.createM3u({
        months: snapshot.months as 1 | 3 | 6 | 12,
        bouquetId: snapshot.bouquetId!,
        reference: orderId,
      });
      const sealed = this.vault.seal({ type: 'm3u', url: line.url });
      await this.database.withTransaction(async (client) => {
        const provider = await client.query<{ id: string }>(
          `insert into app_private.iptv_providers(code, name, adapter_type, is_active)
           values ('neo4k_panel', 'Neo4K Panel', 'm3u', true)
           on conflict (code) do update set is_active = true, updated_at = now()
           returning id`,
        );
        const credential = await client.query<{ id: string }>(
          `insert into app_private.iptv_credentials
             (provider_id, source_type, status, credential_fingerprint,
              encrypted_payload_ciphertext, encrypted_payload_iv,
              encrypted_payload_auth_tag, encryption_key_version,
              username_hint, host_hint, reserved_order_id, reserved_until,
              metadata)
           values ($1, 'm3u', 'reserved', $2, $3, $4, $5, $6, $7, $8,
                   $9, now() + interval '1 day', $10::jsonb)
           returning id`,
          [
            provider.rows[0].id,
            sealed.fingerprint,
            sealed.ciphertext,
            sealed.iv,
            sealed.authTag,
            sealed.keyVersion,
            sealed.usernameHint ?? null,
            sealed.hostHint ?? null,
            orderId,
            JSON.stringify({ panel_user_id: line.userId }),
          ],
        );
        await client.query(
          `update app_private.panel_provisioning_attempts
              set status = 'completed', panel_user_id = $2,
                  credential_id = $3, updated_at = now()
            where order_id = $1 and status = 'requested'`,
          [orderId, line.userId, credential.rows[0].id],
        );
      });
    } catch {
      await this.database.query(
        `update app_private.panel_provisioning_attempts
            set status = 'uncertain', updated_at = now()
          where order_id = $1 and status = 'requested'`,
        [orderId],
      );
      throw new ServiceUnavailableException(
        'Panel provisioning needs manual reconciliation',
      );
    }
  }
}
