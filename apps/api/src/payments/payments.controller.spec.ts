import { BadRequestException } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { PaymentIdempotencyService } from './payment-idempotency.service';

describe('PaymentsController checkout idempotency', () => {
  const checkout = { create: jest.fn() };
  const controller = new PaymentsController(
    {} as never,
    {} as never,
    checkout as never,
    new PaymentIdempotencyService(),
    {} as never,
  );
  const request = {
    authenticatedUser: {
      id: '10000000-0000-4000-8000-000000000001',
      email: 'customer@example.com',
    },
  } as never;

  beforeEach(() => jest.clearAllMocks());

  it('requires a UUID idempotency header', async () => {
    await expect(
      controller.testCheckout(request, undefined),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      controller.testCheckout(request, 'retry-me'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(checkout.create).not.toHaveBeenCalled();
  });

  it('normalizes and forwards a valid idempotency key', async () => {
    checkout.create.mockResolvedValue({ checkoutUrl: 'https://checkout.test' });
    const key = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA';

    await expect(controller.testCheckout(request, key)).resolves.toEqual({
      checkoutUrl: 'https://checkout.test',
    });
    expect(checkout.create).toHaveBeenCalledWith(
      '10000000-0000-4000-8000-000000000001',
      'customer@example.com',
      key.toLowerCase(),
    );
  });
});
