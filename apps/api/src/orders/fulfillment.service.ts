import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service';
import { CredentialCryptoService } from '../iptv/security/credential-crypto.service';

interface PaidOrderRow {
  id: string;
  user_id: string | null;
  plan_id: string;
  status: string;
  duration_days: number;
  duration_months: number;
  customer_email: string;
  customer_phone: string | null;
}

interface CredentialRow {
  id: string;
  provider_expires_at: Date | null;
}

interface SubscriptionRow {
  id: string;
  starts_at: Date;
  ends_at: Date;
}

interface StoredRedemptionRow {
  encrypted_code_ciphertext: Buffer;
  encrypted_code_iv: Buffer;
  encrypted_code_auth_tag: Buffer;
  encryption_key_version: number;
}

export interface FulfillmentResult {
  subscriptionId: string;
  startsAt: Date;
  endsAt: Date;
  redemptionCode: string;
}

@Injectable()
export class FulfillmentService {
  constructor(
    private readonly database: DatabaseService,
    private readonly crypto: CredentialCryptoService,
  ) {}

  fulfillPaidOrder(orderId: string): Promise<FulfillmentResult> {
    return this.database.withTransaction(async (client) => {
      const order = await this.lockOrder(client, orderId);
      if (!order) {
        throw new ConflictException('Order does not exist');
      }

      if (order.status === 'fulfilled') {
        return this.readExistingFulfillment(client, orderId);
      }
      if (!['paid', 'fulfilling'].includes(order.status)) {
        throw new ConflictException('Order is not paid');
      }
      if (!order.user_id) {
        throw new ConflictException(
          'Paid order is not linked to a customer account',
        );
      }

      await client.query(
        `update app_private.orders
            set status = 'fulfilling', updated_at = now()
          where id = $1`,
        [orderId],
      );

      const credential = await this.lockCredential(client, orderId);
      if (!credential) {
        throw new ServiceUnavailableException(
          'No reserved IPTV credential is available for this order',
        );
      }

      await client.query(
        `update app_private.iptv_credentials
            set status = 'assigned',
                assigned_at = now(),
                reserved_until = null,
                updated_at = now()
          where id = $1`,
        [credential.id],
      );

      const subscriptionResult = await client.query<SubscriptionRow>(
        `insert into app_private.subscriptions (
           user_id, order_id, plan_id, credential_id, status, starts_at, ends_at
         ) values (
           $1, $2, $3, $4, 'active', now(),
           least(
             case when $7::integer > 0
               then now() + make_interval(months => $7::integer)
               else now() + make_interval(days => $5)
             end,
             coalesce($6::timestamptz,
               case when $7::integer > 0
                 then now() + make_interval(months => $7::integer)
                 else now() + make_interval(days => $5)
               end)
           )
         )
         returning id, starts_at, ends_at`,
        [
          order.user_id,
          order.id,
          order.plan_id,
          credential.id,
          order.duration_days,
          credential.provider_expires_at,
          order.duration_months,
        ],
      );
      const subscription = subscriptionResult.rows[0];

      const redemptionCode = this.crypto.generateRedemptionCode();
      const encryptedCode = this.crypto.encrypt(
        redemptionCode,
        'redemption-code:v1',
      );
      const redemptionResult = await client.query<{ id: string }>(
        `insert into app_private.redemption_codes (
           subscription_id,
           code_hash,
           encrypted_code_ciphertext,
           encrypted_code_iv,
           encrypted_code_auth_tag,
           encryption_key_version,
           expires_at
         ) values ($1, $2, $3, $4, $5, $6, now() + interval '48 hours')
         returning id`,
        [
          subscription.id,
          this.crypto.hashRedemptionCode(redemptionCode),
          encryptedCode.ciphertext,
          encryptedCode.iv,
          encryptedCode.authTag,
          encryptedCode.keyVersion,
        ],
      );

      await this.enqueueNotifications(
        client,
        order,
        redemptionResult.rows[0].id,
      );

      await client.query(
        `update app_private.orders
            set status = 'fulfilled', fulfilled_at = now(), updated_at = now()
          where id = $1`,
        [orderId],
      );

      return {
        subscriptionId: subscription.id,
        startsAt: subscription.starts_at,
        endsAt: subscription.ends_at,
        redemptionCode,
      };
    });
  }

  private async lockOrder(
    client: PoolClient,
    orderId: string,
  ): Promise<PaidOrderRow | undefined> {
    const result = await client.query<PaidOrderRow>(
      `select o.id,
              o.user_id,
              o.plan_id,
              o.status,
              o.customer_email,
              o.customer_phone,
              coalesce((o.plan_snapshot->>'durationDays')::integer, p.duration_days) as duration_days,
              coalesce((o.plan_snapshot->>'months')::integer, 0) as duration_months
         from app_private.orders o
         join app_private.plans p on p.id = o.plan_id
        where o.id = $1
        for update of o`,
      [orderId],
    );
    return result.rows[0];
  }

  private async lockCredential(
    client: PoolClient,
    orderId: string,
  ): Promise<CredentialRow | undefined> {
    const result = await client.query<CredentialRow>(
      `select id, provider_expires_at
         from app_private.iptv_credentials
        where reserved_order_id = $1
          and status = 'reserved'
        for update skip locked
        limit 1`,
      [orderId],
    );
    return result.rows[0];
  }

  private async enqueueNotifications(
    client: PoolClient,
    order: PaidOrderRow,
    redemptionCodeId: string,
  ): Promise<void> {
    const destinations = [
      { channel: 'email', value: order.customer_email },
      ...(order.customer_phone
        ? [{ channel: 'whatsapp', value: order.customer_phone }]
        : []),
    ];

    for (const destination of destinations) {
      const encrypted = this.crypto.encrypt(
        destination.value,
        'notification-destination:v1',
      );
      await client.query(
        `insert into app_private.notification_outbox (
           user_id,
           order_id,
           channel,
           template_key,
           destination_ciphertext,
           destination_iv,
           destination_auth_tag,
           encryption_key_version,
           template_data
         ) values ($1, $2, $3, 'subscription_activated', $4, $5, $6, $7, $8)`,
        [
          order.user_id,
          order.id,
          destination.channel,
          encrypted.ciphertext,
          encrypted.iv,
          encrypted.authTag,
          encrypted.keyVersion,
          { redemptionCodeId },
        ],
      );
    }
  }

  private async readExistingFulfillment(
    client: PoolClient,
    orderId: string,
  ): Promise<FulfillmentResult> {
    const subscriptionResult = await client.query<SubscriptionRow>(
      `select id, starts_at, ends_at
         from app_private.subscriptions
        where order_id = $1`,
      [orderId],
    );
    const subscription = subscriptionResult.rows[0];
    if (!subscription) {
      throw new ConflictException('Fulfilled order has no subscription');
    }

    const codeResult = await client.query<StoredRedemptionRow>(
      `select encrypted_code_ciphertext,
              encrypted_code_iv,
              encrypted_code_auth_tag,
              encryption_key_version
         from app_private.redemption_codes
        where subscription_id = $1
          and revoked_at is null
        order by created_at desc
        limit 1`,
      [subscription.id],
    );
    const code = codeResult.rows[0];
    if (!code) {
      throw new ConflictException(
        'Fulfilled subscription has no redemption code',
      );
    }

    return {
      subscriptionId: subscription.id,
      startsAt: subscription.starts_at,
      endsAt: subscription.ends_at,
      redemptionCode: this.crypto.decrypt(
        {
          ciphertext: code.encrypted_code_ciphertext,
          iv: code.encrypted_code_iv,
          authTag: code.encrypted_code_auth_tag,
          keyVersion: code.encryption_key_version,
        },
        'redemption-code:v1',
      ),
    };
  }
}
