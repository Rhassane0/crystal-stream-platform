import Stripe from 'stripe';
import { PaymentWebhookService } from './payment-webhook.service';

describe('PaymentWebhookService', () => {
  const secret = 'whsec_test_secret';
  const stripe = new Stripe('sk_test_unconfigured');
  const config = {
    get: jest.fn((name: string) =>
      name === 'STRIPE_WEBHOOK_SECRET' ? secret : undefined,
    ),
  };

  it('verifies, minimizes, and idempotently accepts a Stripe event', async () => {
    const database = { query: jest.fn().mockResolvedValue({ rows: [{ provider_event_id: 'evt_1' }] }) };
    const service = new PaymentWebhookService(database as never, config as never);
    const payload = JSON.stringify({
      id: 'evt_1',
      object: 'event',
      type: 'payment_intent.succeeded',
      data: { object: {
        id: 'pi_1', object: 'payment_intent', amount_received: 1000,
        currency: 'usd', metadata: { order_id: '00000000-0000-4000-8000-000000000001' },
      } },
    });
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
    const event = service.verify(Buffer.from(payload), signature);
    const payment = service.extract(event)!;
    await expect(service.accept(payment)).resolves.toEqual({ accepted: true, duplicate: false });
    expect(payment).toEqual(expect.objectContaining({ paymentId: 'pi_1', amountMinor: 1000, currency: 'USD' }));
    expect(database.query).toHaveBeenCalledWith(
      expect.stringContaining("values ('stripe'"),
      expect.arrayContaining(['evt_1', 'payment_intent.succeeded']),
    );
  });

  it('rejects invalid signatures and ignores unrelated events', () => {
    const service = new PaymentWebhookService({ query: jest.fn() } as never, config as never);
    expect(() => service.verify(Buffer.from('{}'), 'invalid')).toThrow('signature is invalid');
    expect(service.extract({ type: 'customer.created' } as never)).toBeNull();
  });
});
