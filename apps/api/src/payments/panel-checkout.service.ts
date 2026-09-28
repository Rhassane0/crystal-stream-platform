import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import Stripe from 'stripe';
import { DatabaseService } from '../database/database.service';
import { PaymentIdempotencyService } from './payment-idempotency.service';

interface Offer {
  id: string;
  code: string;
  name_en: string;
  duration_months: number;
  duration_days: number;
  bouquet_id: string;
  amount_minor: string;
  currency: string;
}

@Injectable()
export class PanelCheckoutService {
  private readonly stripe: Stripe;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
    private readonly idempotency: PaymentIdempotencyService,
  ) {
    this.stripe = new Stripe(
      config.get<string>('STRIPE_SECRET_KEY') ?? 'sk_test_unconfigured',
    );
  }

  async offers(): Promise<
    Array<{
      code: string;
      name: string;
      amountMinor: number;
      currency: string;
      months: number;
    }>
  > {
    if (!this.enabled()) return [];
    const result = await this.database.query<Offer>(
      `select p.id, p.code, p.name_en, p.duration_days, m.duration_months, m.bouquet_id,
              pp.amount_minor, pp.currency
         from app_private.plans p
         join app_private.panel_plan_mappings m on m.plan_id = p.id and m.enabled = true
         join app_private.plan_prices pp on pp.plan_id = p.id and pp.is_active = true and pp.country_code is null
        where p.is_active = true
        order by m.duration_months`,
    );
    return result.rows.map((row) => ({
      code: row.code,
      name: row.name_en,
      amountMinor: Number(row.amount_minor),
      currency: row.currency,
      months: row.duration_months,
    }));
  }

  async create(
    userId: string,
    email: string | undefined,
    planCode: string,
    key: string,
  ) {
    if (!this.enabled())
      throw new ServiceUnavailableException('Panel checkout is disabled');
    const customerEmail = email?.trim().toLowerCase();
    if (!customerEmail)
      throw new BadRequestException('Authenticated email is required');
    const offers = await this.database.query<Offer>(
      `select p.id, p.code, p.name_en, p.duration_days, m.duration_months, m.bouquet_id,
              pp.amount_minor, pp.currency
         from app_private.plans p
         join app_private.panel_plan_mappings m on m.plan_id = p.id and m.enabled = true
         join app_private.plan_prices pp on pp.plan_id = p.id and pp.is_active = true and pp.country_code is null
        where p.code = $1 and p.is_active = true`,
      [planCode],
    );
    const offer = offers.rows[0];
    if (!offer || offers.rows.length !== 1)
      throw new BadRequestException('Plan is not available');
    const amountMinor = Number(offer.amount_minor);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0)
      throw new ServiceUnavailableException('Invalid plan price');
    const fingerprint = this.idempotency.fingerprint({
      provider: 'stripe',
      planCode,
      amountMinor,
      currency: offer.currency,
      quantity: 1,
      customerReference: customerEmail,
    });

    const order = await this.database.withTransaction(async (client) => {
      await client.query(
        'select pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`checkout:${userId}`],
      );
      const replay = await client.query<{
        id: string;
        request_fingerprint: Buffer;
        provider_checkout_url: string | null;
      }>(
        `select id, request_fingerprint, provider_checkout_url
           from app_private.orders where user_id = $1 and idempotency_key = $2`,
        [userId, key],
      );
      if (replay.rows[0]) return replay.rows[0];
      const active = await client.query<{ exists: boolean }>(
        `select exists(select 1 from app_private.subscriptions
                        where user_id = $1 and status = 'active' and ends_at > now()) as exists`,
        [userId],
      );
      if (active.rows[0]?.exists)
        throw new ConflictException(
          'This customer already has an active subscription',
        );
      const open = await client.query<{ exists: boolean }>(
        `select exists(select 1 from app_private.orders
                        where user_id = $1 and status in ('pending','awaiting_payment')
                          and checkout_expires_at > now()) as exists`,
        [userId],
      );
      if (open.rows[0]?.exists)
        throw new ConflictException('A payment checkout is already open');
      await client.query(
        `insert into app_private.profiles(id) values ($1) on conflict (id) do nothing`,
        [userId],
      );
      const id = randomUUID();
      await client.query(
        `insert into app_private.orders
           (id, user_id, plan_id, status, customer_email, locale, currency,
            amount_minor, plan_snapshot, idempotency_key, request_fingerprint,
            payment_provider, checkout_expires_at)
         values ($1,$2,$3,'awaiting_payment',$4,'en',$5,$6,$7::jsonb,$8,$9,
                 'stripe',now() + interval '30 minutes')`,
        [
          id,
          userId,
          offer.id,
          customerEmail,
          offer.currency,
          amountMinor,
          JSON.stringify({
            code: offer.code,
            panel: 'neo4k',
            months: offer.duration_months,
            durationDays: offer.duration_days,
            bouquetId: offer.bouquet_id,
          }),
          key,
          fingerprint,
        ],
      );
      return {
        id,
        request_fingerprint: fingerprint,
        provider_checkout_url: null,
      };
    });
    if (!order.request_fingerprint.equals(fingerprint))
      throw new ConflictException(
        'Idempotency key was already used for a different purchase',
      );
    if (order.provider_checkout_url)
      return {
        orderId: order.id,
        checkoutUrl: order.provider_checkout_url,
        replayed: true,
      };

    const successUrl = new URL(
      this.config.get<string>('PANEL_CHECKOUT_SUCCESS_URL')!,
    );
    successUrl.searchParams.set('payment', 'success');
    successUrl.searchParams.set('session_id', '{CHECKOUT_SESSION_ID}');
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: 'payment',
        client_reference_id: userId,
        customer_email: customerEmail,
        line_items: [
          {
            price_data: {
              currency: offer.currency.toLowerCase(),
              product_data: { name: `+Nova ${offer.name_en}` },
              unit_amount: amountMinor,
            },
            quantity: 1,
          },
        ],
        metadata: { order_id: order.id, user_id: userId },
        payment_intent_data: { metadata: { order_id: order.id } },
        success_url: successUrl
          .toString()
          .replace('%7BCHECKOUT_SESSION_ID%7D', '{CHECKOUT_SESSION_ID}'),
        cancel_url: this.config.get<string>('PANEL_CHECKOUT_CANCEL_URL')!,
      },
      { idempotencyKey: this.idempotency.providerKey(userId, key) },
    );
    if (!session.url)
      throw new ServiceUnavailableException(
        'Stripe did not return a checkout URL',
      );
    await this.database.query(
      `update app_private.orders set provider_checkout_id = $2,
          provider_checkout_url = $3, updated_at = now()
        where id = $1 and payment_provider = 'stripe'`,
      [order.id, session.id, session.url],
    );
    return { orderId: order.id, checkoutUrl: session.url, replayed: false };
  }

  private enabled(): boolean {
    return (
      this.config.get<string>('PANEL_CHECKOUT_ENABLED') === 'true' &&
      this.config.get<string>('PAYMENT_PROVIDER') === 'stripe' &&
      (this.config.get<string>('STRIPE_SECRET_KEY') ?? '').startsWith(
        'sk_test_',
      ) &&
      Boolean(this.config.get<string>('NEO4K_PANEL_API_KEY'))
    );
  }
}
