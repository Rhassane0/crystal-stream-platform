import {
  BadRequestException,
  Injectable,
  PayloadTooLargeException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { DatabaseService } from '../database/database.service';

export interface VerifiedPaymentEvent {
  eventId: string;
  eventType:
    | 'checkout.session.completed'
    | 'checkout.session.async_payment_succeeded'
    | 'payment_intent.succeeded';
  orderId: string;
  paymentId: string;
  amountMinor: number;
  currency: string;
  customerEmail?: string;
}

@Injectable()
export class PaymentWebhookService {
  private static readonly MAX_PAYLOAD_BYTES = 256 * 1024;
  private readonly stripe: Stripe;
  private readonly webhookSecret?: string;

  constructor(
    private readonly database: DatabaseService,
    config: ConfigService,
  ) {
    this.stripe = new Stripe(
      config.get<string>('STRIPE_SECRET_KEY') ?? 'sk_test_unconfigured',
    );
    this.webhookSecret = config.get<string>('STRIPE_WEBHOOK_SECRET');
  }

  verify(rawBody: Buffer, signature?: string): Stripe.Event {
    if (rawBody.byteLength > PaymentWebhookService.MAX_PAYLOAD_BYTES) {
      throw new PayloadTooLargeException(
        'Payment webhook payload is too large',
      );
    }
    if (!signature || !this.webhookSecret) {
      throw new UnauthorizedException('Payment webhook signature is invalid');
    }
    try {
      return this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        this.webhookSecret,
      );
    } catch {
      throw new UnauthorizedException('Payment webhook signature is invalid');
    }
  }

  extract(event: Stripe.Event): VerifiedPaymentEvent | null {
    if (
      event.type === 'checkout.session.completed' ||
      event.type === 'checkout.session.async_payment_succeeded'
    ) {
      const session = event.data.object;
      if (session.payment_status !== 'paid') return null;
      return this.toPaymentEvent({
        event,
        orderId: session.metadata?.order_id ?? session.metadata?.orderId,
        paymentId:
          typeof session.payment_intent === 'string'
            ? session.payment_intent
            : (session.payment_intent?.id ?? session.id),
        amountMinor: session.amount_total,
        currency: session.currency,
        customerEmail:
          session.customer_details?.email ?? session.customer_email,
      });
    }
    if (event.type === 'payment_intent.succeeded') {
      const intent = event.data.object;
      return this.toPaymentEvent({
        event,
        orderId: intent.metadata?.order_id ?? intent.metadata?.orderId,
        paymentId: intent.id,
        amountMinor: intent.amount_received,
        currency: intent.currency,
        customerEmail: intent.receipt_email,
      });
    }
    return null;
  }

  async accept(payment: VerifiedPaymentEvent): Promise<{
    accepted: boolean;
    duplicate: boolean;
  }> {
    const payload = JSON.stringify(payment);
    if (
      Buffer.byteLength(payload, 'utf8') >
      PaymentWebhookService.MAX_PAYLOAD_BYTES
    ) {
      throw new PayloadTooLargeException(
        'Payment webhook payload is too large',
      );
    }
    const result = await this.database.query<{ provider_event_id: string }>(
      `insert into app_private.payment_events
         (provider, provider_event_id, event_type, signature_verified, payload)
       values ('stripe', $1, $2, true, $3::jsonb)
       on conflict (provider, provider_event_id) do nothing
       returning provider_event_id`,
      [payment.eventId, payment.eventType, payload],
    );
    const accepted = result.rows.length > 0;
    return { accepted, duplicate: !accepted };
  }

  markProcessed(eventId: string): Promise<unknown> {
    return this.database.query(
      `update app_private.payment_events
          set processed_at = now(), processing_error = null
        where provider = 'stripe' and provider_event_id = $1`,
      [eventId],
    );
  }

  markFailed(eventId: string, error: unknown): Promise<unknown> {
    const message =
      error instanceof Error ? error.message : 'Payment processing failed';
    return this.database.query(
      `update app_private.payment_events
          set processing_error = $2
        where provider = 'stripe' and provider_event_id = $1`,
      [
        eventId,
        message
          .replace(/(sk_|pk_|whsec_)[A-Za-z0-9_]+/g, '[REDACTED]')
          .slice(0, 500),
      ],
    );
  }

  private toPaymentEvent(input: {
    event: Stripe.Event;
    orderId?: string;
    paymentId: string;
    amountMinor: number | null;
    currency: string | null;
    customerEmail?: string | null;
  }): VerifiedPaymentEvent {
    if (!input.orderId || !/^[0-9a-f-]{36}$/i.test(input.orderId)) {
      throw new BadRequestException('Stripe event is missing a valid order_id');
    }
    if (
      !Number.isSafeInteger(input.amountMinor) ||
      input.amountMinor! < 0 ||
      !input.currency
    ) {
      throw new BadRequestException('Stripe event has invalid payment totals');
    }
    return {
      eventId: input.event.id,
      eventType: input.event.type as VerifiedPaymentEvent['eventType'],
      orderId: input.orderId,
      paymentId: input.paymentId,
      amountMinor: input.amountMinor!,
      currency: input.currency.toUpperCase(),
      customerEmail: input.customerEmail ?? undefined,
    };
  }
}
