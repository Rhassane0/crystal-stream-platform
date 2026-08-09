import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.service';
import { FulfillmentService } from '../orders/fulfillment.service';
import { VerifiedPaymentEvent } from './payment-webhook.service';

interface ClaimedEventRow {
  id: string;
  payload: VerifiedPaymentEvent;
}

@Injectable()
export class PaymentWorkerService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly database: DatabaseService,
    private readonly fulfillment: FulfillmentService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    if (this.config.get<string>('STRIPE_WEBHOOK_SECRET')) {
      this.timer = setInterval(() => void this.processOnce(), 1_000);
    }
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async processOnce(): Promise<boolean> {
    const event = await this.claim();
    if (!event) return false;
    try {
      await this.recordPayment(event.payload);
      await this.fulfillment.fulfillPaidOrder(event.payload.orderId);
      await this.database.query(
        `update app_private.payment_events
            set processed_at = now(), processing_error = null
          where id = $1`,
        [event.id],
      );
    } catch (error) {
      await this.database.query(
        `update app_private.payment_events
            set processing_started_at = null, processing_error = $2
          where id = $1`,
        [event.id, this.safeError(error)],
      );
    }
    return true;
  }

  private async claim(): Promise<ClaimedEventRow | null> {
    const result = await this.database.query<ClaimedEventRow>(
      `with candidate as (
         select id from app_private.payment_events
          where provider = 'stripe'
            and processed_at is null
            and (processing_started_at is null or processing_started_at < now() - interval '5 minutes')
          order by received_at
          for update skip locked
          limit 1
       )
       update app_private.payment_events e
          set processing_started_at = now(), processing_error = null
         from candidate
        where e.id = candidate.id
       returning e.id::text, e.payload`,
    );
    return result.rows[0] ?? null;
  }

  private async recordPayment(payment: VerifiedPaymentEvent): Promise<void> {
    await this.database.withTransaction(async (client) => {
      const orderResult = await client.query<{
        id: string;
        amount_minor: string;
        currency: string;
        status: string;
      }>(
        `select id, amount_minor, currency, status
           from app_private.orders where id = $1 for update`,
        [payment.orderId],
      );
      const order = orderResult.rows[0];
      if (!order) throw new Error('Stripe payment references an unknown order');
      if (Number(order.amount_minor) !== payment.amountMinor || order.currency !== payment.currency) {
        throw new Error('Stripe payment total does not match the order');
      }
      await client.query(
        `insert into app_private.payments
           (order_id, provider, provider_payment_id, status, currency, amount_minor, authorized_at, paid_at)
         values ($1, 'stripe', $2, 'paid', $3, $4, now(), now())
         on conflict (provider, provider_payment_id) do update
           set status = 'paid', paid_at = coalesce(app_private.payments.paid_at, now()), updated_at = now()`,
        [payment.orderId, payment.paymentId, payment.currency, payment.amountMinor],
      );
      if (order.status !== 'fulfilled') {
        await client.query(
          `update app_private.orders
              set status = 'paid', paid_at = coalesce(paid_at, now()), updated_at = now()
            where id = $1`,
          [payment.orderId],
        );
      }
    });
  }

  private safeError(error: unknown): string {
    const message = error instanceof Error ? error.message : 'Payment processing failed';
    return message.replace(/(sk_|pk_|whsec_|re_)[A-Za-z0-9_]+/g, '[REDACTED]').slice(0, 500);
  }
}
