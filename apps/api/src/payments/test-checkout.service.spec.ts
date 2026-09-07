import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { TestCheckoutService } from './test-checkout.service';
import { PaymentIdempotencyService } from './payment-idempotency.service';

describe('TestCheckoutService idempotent replay', () => {
  const userId = '10000000-0000-4000-8000-000000000001';
  const email = 'customer@example.com';
  const key = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  function fingerprint() {
    return createHash('sha256')
      .update(
        JSON.stringify({
          version: 1,
          provider: 'stripe',
          planCode: 'staging_xtream_1_day',
          amountMinor: 9900,
          currency: 'MAD',
          quantity: 1,
          customerReference: email,
        }),
      )
      .digest();
  }

  function service(requestFingerprint: Buffer) {
    const database = {
      query: jest.fn().mockResolvedValue({
        rows: [
          {
            id: '20000000-0000-4000-8000-000000000001',
            request_fingerprint: requestFingerprint,
            provider_checkout_id: 'cs_test_existing',
            provider_checkout_url: 'https://checkout.stripe.test/existing',
          },
        ],
      }),
    };
    return {
      database,
      checkout: new TestCheckoutService(
        database as never,
        {} as never,
        { reserveForCheckout: jest.fn() } as never,
        { inspectCredential: jest.fn() } as never,
        {} as never,
        new PaymentIdempotencyService(),
        new ConfigService({
          TEST_CHECKOUT_ENABLED: 'true',
          PAYMENT_PROVIDER: 'stripe',
          STRIPE_SECRET_KEY: 'sk_test_unconfigured',
        }),
      ),
    };
  }

  it('returns the original checkout for the same key and purchase', async () => {
    const { checkout, database } = service(fingerprint());
    await expect(checkout.create(userId, email, key)).resolves.toEqual({
      orderId: '20000000-0000-4000-8000-000000000001',
      checkoutUrl: 'https://checkout.stripe.test/existing',
      replayed: true,
    });
    expect(database.query).toHaveBeenCalledTimes(1);
  });

  it('rejects reuse of one key for different purchase parameters', async () => {
    const { checkout } = service(Buffer.alloc(32, 7));
    await expect(checkout.create(userId, email, key)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
