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
import { InventoryService } from '../orders/inventory.service';
import { PaymentProcessingService } from './payment-processing.service';
import { PaymentIdempotencyService } from './payment-idempotency.service';

const TEST_AMOUNT_MINOR = 9900;
const TEST_PLAN_CODE = 'staging_xtream_1_day';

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

    try {
      await this.inventory.reserveForCheckout(order.id, 30, 15);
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
                  name: 'Crystal Stream one-day staging test',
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
    } catch (error) {
      // A network error can happen after Stripe accepted the request. Preserve
      // the order/reservation so retrying the same key can recover the same
      // provider session through Stripe's idempotency contract.
      throw error;
    }
  }

  async confirm(userId: string, sessionId: string) {
    this.assertEnabled();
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

  private configuredCredential() {
    const host = this.config.get<string>('TEST_IPTV_HOST');
    const username = this.config.get<string>('TEST_IPTV_USERNAME');
    const password = this.config.get<string>('TEST_IPTV_PASSWORD');
    if (!host || !username || !password) {
      throw new ServiceUnavailableException(
        'Temporary IPTV test credentials are not configured',
      );
    }
    return { type: 'xtream' as const, host, username, password };
  }

  private async ensureAvailableCredential(): Promise<void> {
    const available = await this.database.query<{ exists: boolean }>(
      `select exists(
         select 1 from app_private.iptv_credentials
          where status = 'available'
            and provider_expires_at > now() + interval '15 minutes'
       ) as exists`,
    );
    if (available.rows[0]?.exists) return;

    const credential = this.configuredCredential();
    const account = await this.xtream.inspectCredential(credential);
    if (!account.active || !account.expiresAt) {
      throw new ServiceUnavailableException(
        'The temporary IPTV test credential is inactive or has no expiry',
      );
    }
    if (account.expiresAt.getTime() <= Date.now() + 15 * 60 * 1000) {
      throw new ServiceUnavailableException(
        'The temporary IPTV test credential expires too soon',
      );
    }

    const sealed = this.vault.seal(credential);
    const stored = await this.database.withTransaction(async (client) => {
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
         values ($1, 'xtream', 'available', $2, $3, $4, $5, $6, $7, $8, $9,
                 '{"staging_test":true,"customer_credentials_disclosed":false}'::jsonb)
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
        ],
      );
    });
    if (!stored.rows[0]) {
      throw new ServiceUnavailableException(
        'The temporary IPTV credential is already assigned',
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
