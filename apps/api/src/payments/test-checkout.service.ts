import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { CredentialVaultService } from '../iptv/credential-vault.service';
import { XtreamProviderAdapter } from '../iptv/xtream-provider.adapter';
import { xtreamCredentialFromM3u } from '../iptv/domain/credential';
import { InventoryService } from '../orders/inventory.service';
import { PaymentProcessingService } from './payment-processing.service';
import { PaymentIdempotencyService } from './payment-idempotency.service';

const TEST_AMOUNT_MINOR = 9900;
const TEST_PLAN_CODE = 'staging_xtream_1_day';
const TEST_PROVIDER_CODE = 'staging_test_provider';
const TEST_POOL_VERSION = 'one_day_v1';

interface IdempotentOrderRow {
  id: string;
  request_fingerprint: Buffer;
  provider_checkout_id: string | null;
  provider_checkout_url: string | null;
}

@Injectable()
export class TestCheckoutService {
  private readonly stripe: Stripe;

  constructor(
    private readonly database: DatabaseService,
    private readonly vault: CredentialVaultService,
    private readonly inventory: InventoryService,
    private readonly xtream: XtreamProviderAdapter,
    private readonly processing: PaymentProcessingService,
    private readonly idempotency: PaymentIdempotencyService,
    private readonly config: ConfigService,
  ) {
    this.stripe = new Stripe(
      config.get<string>('STRIPE_SECRET_KEY') ?? 'sk_test_unconfigured',
    );
  }

  async create(
    userId: string,
    email: string | undefined,
    idempotencyKey: string,
  ) {
    this.assertEnabled();
    const customerEmail = email?.trim().toLowerCase();
    if (!customerEmail) {
      throw new BadRequestException('Authenticated email is required');
    }

    const fingerprint = this.idempotency.fingerprint({
      provider: 'stripe',
      planCode: TEST_PLAN_CODE,
      amountMinor: TEST_AMOUNT_MINOR,
      currency: 'MAD',
      quantity: 1,
      customerReference: customerEmail,
    });
    const replay = await this.findIdempotentOrder(userId, idempotencyKey);
    if (replay) {
      const completedReplay = this.replayOrder(replay, fingerprint);
      if (completedReplay) return completedReplay;
    }

    if (!replay) {
      await this.ensureAvailableCredential();
      await this.expireAbandonedCheckouts(userId);
    }

    const order = await this.database.withTransaction(async (client) => {
      // Serialize order creation per customer. Locking only the key would still
      // allow two distinct retry keys to create simultaneous open checkouts.
      await client.query(
        'select pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`checkout:${userId}`],
      );
      const replayResult = await client.query<IdempotentOrderRow>(
        `select id, request_fingerprint, provider_checkout_id, provider_checkout_url
           from app_private.orders
          where user_id = $1 and idempotency_key = $2`,
        [userId, idempotencyKey],
      );
      if (replayResult.rows[0]) return replayResult.rows[0];

      const active = await client.query<{ exists: boolean }>(
        `select exists(
           select 1 from app_private.subscriptions
            where user_id = $1 and status = 'active' and ends_at > now()
         ) as exists`,
        [userId],
      );
      if (active.rows[0]?.exists) {
        throw new ConflictException(
          'This customer already has an active subscription',
        );
      }
      const open = await client.query<{ exists: boolean }>(
        `select exists(
           select 1 from app_private.orders
            where user_id = $1 and status in ('pending', 'awaiting_payment')
              and checkout_expires_at > now()
         ) as exists`,
        [userId],
      );
      if (open.rows[0]?.exists) {
        throw new ConflictException(
          'A payment checkout is already open. Complete or cancel it before starting another one.',
        );
      }
      const plan = await client.query<{ id: string }>(
        `insert into app_private.plans
           (code, name_ar, name_en, description_ar, description_en,
            duration_days, max_devices, max_connections, is_active)
         values
           ($1, 'اختبار Xtream ليوم واحد',
            'One-day Xtream staging test', 'اختبار مرحلي، وليس للبيع.',
            'Staging-only test; not for sale.', 1, 1, 1, true)
         on conflict (code) do update
           set duration_days = 1, max_devices = 1, max_connections = 1,
               is_active = true, updated_at = now()
         returning id`,
        [TEST_PLAN_CODE],
      );
      await client.query(
        `insert into app_private.profiles (id)
         values ($1) on conflict (id) do nothing`,
        [userId],
      );
      const id = randomUUID();
      await client.query(
        `insert into app_private.orders
           (id, user_id, plan_id, status, customer_email, locale,
            currency, amount_minor, plan_snapshot, idempotency_key,
            request_fingerprint, payment_provider)
         values ($1, $2, $3, 'pending', $4, 'en', 'MAD', $5,
                 '{"code":"staging_xtream_1_day","test":true,"credentials_disclosed":false}'::jsonb,
                 $6, $7, 'stripe')
         returning id, request_fingerprint, provider_checkout_id, provider_checkout_url`,
        [
          id,
          userId,
          plan.rows[0].id,
          customerEmail,
          TEST_AMOUNT_MINOR,
          idempotencyKey,
          fingerprint,
        ],
      );
      return {
        id,
        request_fingerprint: fingerprint,
        provider_checkout_id: null,
        provider_checkout_url: null,
      } satisfies IdempotentOrderRow;
    });

    if (!order.request_fingerprint.equals(fingerprint)) {
      throw new ConflictException(
        'Idempotency key was already used for a different purchase',
      );
    }
    if (order.provider_checkout_url) {
      return {
        orderId: order.id,
        checkoutUrl: order.provider_checkout_url,
        replayed: true,
      };
    }

    await this.inventory.reserveForCheckout(
      order.id,
      30,
      15,
      TEST_PROVIDER_CODE,
    );
    const successUrl = new URL(
      this.config.get<string>('TEST_CHECKOUT_SUCCESS_URL')!,
    );
    successUrl.searchParams.set('payment', 'success');
    successUrl.searchParams.set('session_id', '{CHECKOUT_SESSION_ID}');
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: 'payment',
        integration_identifier: this.integrationIdentifier(idempotencyKey),
        client_reference_id: userId,
        customer_email: customerEmail,
        line_items: [
          {
            price_data: {
              currency: 'mad',
              product_data: {
                name: '+Nova one-day staging test',
              },
              unit_amount: TEST_AMOUNT_MINOR,
            },
            quantity: 1,
          },
        ],
        metadata: { order_id: order.id, user_id: userId },
        payment_intent_data: { metadata: { order_id: order.id } },
        success_url: successUrl
          .toString()
          .replace('%7BCHECKOUT_SESSION_ID%7D', '{CHECKOUT_SESSION_ID}'),
        cancel_url: this.config.get<string>('TEST_CHECKOUT_CANCEL_URL')!,
      },
      {
        idempotencyKey: this.idempotency.providerKey(userId, idempotencyKey),
      },
    );
    if (!session.url) {
      throw new ServiceUnavailableException(
        'Stripe did not return a checkout URL',
      );
    }
    await this.database.query(
      `update app_private.orders
            set provider_checkout_id = $2, provider_checkout_url = $3, updated_at = now()
          where id = $1 and payment_provider = 'stripe'`,
      [order.id, session.id, session.url],
    );
    return { orderId: order.id, checkoutUrl: session.url, replayed: false };
  }

  async confirm(userId: string, sessionId: string) {
    if (
      this.config.get<string>('PAYMENT_PROVIDER') !== 'stripe' ||
      (this.config.get<string>('TEST_CHECKOUT_ENABLED') !== 'true' &&
        this.config.get<string>('PANEL_CHECKOUT_ENABLED') !== 'true')
    ) {
      throw new ServiceUnavailableException(
        'Stripe checkout confirmation is disabled',
      );
    }
    if (!/^cs_(?:test_)?[A-Za-z0-9_]+$/.test(sessionId)) {
      throw new BadRequestException('Invalid Stripe Checkout Session');
    }
    const session = await this.stripe.checkout.sessions.retrieve(sessionId, {
      expand: ['payment_intent'],
    });
    if (session.payment_status !== 'paid') {
      throw new ConflictException('Stripe Checkout Session is not paid');
    }
    if (
      session.client_reference_id !== userId ||
      session.metadata?.user_id !== userId
    ) {
      throw new ConflictException('Checkout does not belong to this customer');
    }
    const orderId = session.metadata?.order_id;
    if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId)) {
      throw new BadRequestException(
        'Stripe Checkout Session has no valid order',
      );
    }
    const paymentIntent = session.payment_intent;
    const paymentId =
      typeof paymentIntent === 'string'
        ? paymentIntent
        : (paymentIntent?.id ?? session.id);
    if (!Number.isSafeInteger(session.amount_total) || !session.currency) {
      throw new BadRequestException(
        'Stripe Checkout Session has invalid totals',
      );
    }
    const fulfillment = await this.processing.process(
      {
        eventId: `checkout-confirmation:${session.id}`,
        eventType: 'checkout.session.completed',
        orderId,
        paymentId,
        amountMinor: session.amount_total!,
        currency: session.currency.toUpperCase(),
        customerEmail:
          session.customer_details?.email ??
          session.customer_email ??
          undefined,
      },
      userId,
    );
    return {
      status: 'fulfilled' as const,
      subscriptionId: fulfillment.subscriptionId,
      startsAt: fulfillment.startsAt,
      endsAt: fulfillment.endsAt,
    };
  }

  private assertEnabled(): void {
    if (
      this.config.get<string>('TEST_CHECKOUT_ENABLED') !== 'true' ||
      this.config.get<string>('PAYMENT_PROVIDER') !== 'stripe'
    ) {
      throw new ServiceUnavailableException('Stripe test checkout is disabled');
    }
  }

  private configuredCredentials() {
    const pool = this.config.get<string>('TEST_IPTV_POOL_URLS_JSON');
    if (pool) {
      let values: unknown;
      try {
        values = JSON.parse(pool);
      } catch {
        throw new ServiceUnavailableException(
          'Temporary IPTV pool configuration is invalid',
        );
      }
      if (
        !Array.isArray(values) ||
        values.length === 0 ||
        values.length > 100
      ) {
        throw new ServiceUnavailableException(
          'Temporary IPTV pool configuration is invalid',
        );
      }
      return values.map((value) => {
        if (typeof value !== 'string') {
          throw new ServiceUnavailableException(
            'Temporary IPTV pool configuration is invalid',
          );
        }
        try {
          const credential = xtreamCredentialFromM3u({
            type: 'm3u',
            url: value,
          });
          if (!credential) throw new Error('not an Xtream URL');
          return credential;
        } catch {
          throw new ServiceUnavailableException(
            'Temporary IPTV pool configuration is invalid',
          );
        }
      });
    }

    const host = this.config.get<string>('TEST_IPTV_HOST');
    const username = this.config.get<string>('TEST_IPTV_USERNAME');
    const password = this.config.get<string>('TEST_IPTV_PASSWORD');
    if (!host || !username || !password) {
      throw new ServiceUnavailableException(
        'Temporary IPTV test credentials are not configured',
      );
    }
    return [{ type: 'xtream' as const, host, username, password }];
  }

  private async ensureAvailableCredential(): Promise<void> {
    const available = await this.database.query<{ exists: boolean }>(
      `select exists(
         select 1 from app_private.iptv_credentials c
         join app_private.iptv_providers p on p.id = c.provider_id
          where c.status = 'available'
            and p.code = $1
            and c.metadata->>'checkout_pool' = $2
            and c.provider_expires_at > now() + interval '15 minutes'
       ) as exists`,
      [TEST_PROVIDER_CODE, TEST_POOL_VERSION],
    );
    if (available.rows[0]?.exists) return;

    const credentials = this.configuredCredentials();
    const inspected = await Promise.all(
      credentials.map(async (credential) => ({
        credential,
        account: await this.xtream.inspectCredential(credential),
      })),
    );
    const usable = inspected.filter(
      ({ account }) =>
        account.active &&
        account.expiresAt &&
        account.expiresAt.getTime() > Date.now() + 15 * 60 * 1000,
    );
    if (usable.length === 0) {
      throw new ServiceUnavailableException(
        'No active temporary IPTV subscriptions are available',
      );
    }

    const stored = await this.database.withTransaction(async (client) => {
      const provider = await client.query<{ id: string }>(
        `insert into app_private.iptv_providers
           (code, name, adapter_type, is_active)
         values ($1,
                 'Authorized staging IPTV test provider', 'xtream', true)
         on conflict (code) do update
           set is_active = true, updated_at = now()
         returning id`,
        [TEST_PROVIDER_CODE],
      );
      const storedIds: string[] = [];
      for (const { credential, account } of usable) {
        const sealed = this.vault.seal(credential);
        const result = await client.query<{ id: string }>(
          `insert into app_private.iptv_credentials
           (provider_id, source_type, status, credential_fingerprint,
            encrypted_payload_ciphertext, encrypted_payload_iv,
            encrypted_payload_auth_tag, encryption_key_version,
            username_hint, host_hint, provider_expires_at, metadata)
         values ($1, 'xtream', 'available', $2, $3, $4, $5, $6, $7, $8, $9,
                 jsonb_build_object(
                   'staging_test', true,
                   'checkout_pool', $10::text,
                   'customer_credentials_disclosed', false
                 ))
         on conflict (credential_fingerprint) do update
           set encrypted_payload_ciphertext = excluded.encrypted_payload_ciphertext,
               encrypted_payload_iv = excluded.encrypted_payload_iv,
               encrypted_payload_auth_tag = excluded.encrypted_payload_auth_tag,
               encryption_key_version = excluded.encryption_key_version,
               username_hint = excluded.username_hint,
               host_hint = excluded.host_hint,
               provider_expires_at = excluded.provider_expires_at,
               status = 'available', reserved_order_id = null,
               reserved_until = null, updated_at = now()
         where app_private.iptv_credentials.status = 'available'
            or (app_private.iptv_credentials.status = 'reserved'
                and app_private.iptv_credentials.reserved_until <= now())
         returning id`,
          [
            provider.rows[0].id,
            sealed.fingerprint,
            sealed.ciphertext,
            sealed.iv,
            sealed.authTag,
            sealed.keyVersion,
            sealed.usernameHint,
            sealed.hostHint,
            account.expiresAt,
            TEST_POOL_VERSION,
          ],
        );
        if (result.rows[0]) storedIds.push(result.rows[0].id);
      }
      return storedIds;
    });
    if (stored.length === 0) {
      throw new ServiceUnavailableException(
        'The temporary IPTV subscriptions are already assigned',
      );
    }
  }

  private cancelCheckout(orderId: string): Promise<unknown> {
    return this.database.withTransaction(async (client) => {
      await client.query(
        `update app_private.iptv_credentials
            set status = 'available', reserved_order_id = null,
                reserved_until = null, updated_at = now()
          where reserved_order_id = $1 and status = 'reserved'`,
        [orderId],
      );
      await client.query(
        `update app_private.orders
            set status = 'cancelled', cancelled_at = now(), updated_at = now()
          where id = $1 and status in ('pending', 'awaiting_payment')`,
        [orderId],
      );
    });
  }

  private expireAbandonedCheckouts(userId: string): Promise<unknown> {
    return this.database.withTransaction(async (client) => {
      const expired = await client.query<{ id: string }>(
        `select id
           from app_private.orders
          where user_id = $1
            and status in ('pending', 'awaiting_payment')
            and (checkout_expires_at is null or checkout_expires_at <= now())
          for update`,
        [userId],
      );
      if (expired.rows.length === 0) return;

      const orderIds = expired.rows.map((order) => order.id);
      await client.query(
        `update app_private.iptv_credentials
            set status = 'available', reserved_order_id = null,
                reserved_until = null, updated_at = now()
          where reserved_order_id = any($1::uuid[]) and status = 'reserved'`,
        [orderIds],
      );
      await client.query(
        `update app_private.orders
            set status = 'cancelled', cancelled_at = now(), updated_at = now()
          where id = any($1::uuid[])
            and status in ('pending', 'awaiting_payment')`,
        [orderIds],
      );
    });
  }

  private async findIdempotentOrder(userId: string, idempotencyKey: string) {
    const result = await this.database.query<IdempotentOrderRow>(
      `select id, request_fingerprint, provider_checkout_id, provider_checkout_url
         from app_private.orders where user_id = $1 and idempotency_key = $2`,
      [userId, idempotencyKey],
    );
    return result.rows[0];
  }

  private replayOrder(order: IdempotentOrderRow, fingerprint: Buffer) {
    if (!order.request_fingerprint.equals(fingerprint)) {
      throw new ConflictException(
        'Idempotency key was already used for a different purchase',
      );
    }
    if (!order.provider_checkout_url) return undefined;
    return {
      orderId: order.id,
      checkoutUrl: order.provider_checkout_url,
      replayed: true,
    };
  }

  private integrationIdentifier(idempotencyKey: string): string {
    return `crystal_stream_${idempotencyKey.replaceAll('-', '').slice(0, 24)}`;
  }
}
