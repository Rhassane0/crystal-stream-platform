import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import { PaymentIdempotencyService } from './payment-idempotency.service';
import { PanelCheckoutService } from './panel-checkout.service';

describe('PanelCheckoutService', () => {
  it('keeps offers and checkout closed by default', async () => {
    const database = { query: jest.fn() };
    const service = new PanelCheckoutService(
      database as never,
      new ConfigService({
        PAYMENT_PROVIDER: 'stripe',
        STRIPE_SECRET_KEY: 'sk_test_unconfigured',
      }),
      new PaymentIdempotencyService(),
    );
    await expect(service.offers()).resolves.toEqual([]);
    await expect(
      service.create('user-id', 'buyer@example.test', 'nova_monthly', 'key'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(database.query).not.toHaveBeenCalled();
  });

  it('returns only explicitly configured active plan offers', async () => {
    const database = {
      query: jest.fn().mockResolvedValue({
        rows: [
          {
            code: 'nova_monthly',
            name_en: 'One month',
            amount_minor: '4900',
            currency: 'MAD',
            duration_months: 1,
          },
        ],
      }),
    };
    const service = new PanelCheckoutService(
      database as never,
      new ConfigService({
        PANEL_CHECKOUT_ENABLED: 'true',
        PAYMENT_PROVIDER: 'stripe',
        STRIPE_SECRET_KEY: 'sk_test_unconfigured',
        NEO4K_PANEL_API_KEY: 'dummy',
      }),
      new PaymentIdempotencyService(),
    );
    await expect(service.offers()).resolves.toEqual([
      {
        code: 'nova_monthly',
        name: 'One month',
        amountMinor: 4900,
        currency: 'MAD',
        months: 1,
      },
    ]);
    expect(database.query).toHaveBeenCalledWith(
      expect.stringContaining('m.enabled = true'),
    );
  });
});
