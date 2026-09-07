import { BadRequestException } from '@nestjs/common';
import { PaymentIdempotencyService } from './payment-idempotency.service';

describe('PaymentIdempotencyService', () => {
  const service = new PaymentIdempotencyService();

  it('normalizes UUID keys and rejects arbitrary retry values', () => {
    expect(service.normalizeKey('AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA')).toBe(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    );
    expect(() => service.normalizeKey('same-order')).toThrow(
      BadRequestException,
    );
  });

  it('creates stable fingerprints and provider keys without exposing customer data', () => {
    const intent = {
      provider: 'future_gateway',
      planCode: 'monthly',
      amountMinor: 12900,
      currency: 'MAD',
      quantity: 1,
      customerReference: 'customer@example.com',
    };
    expect(service.fingerprint(intent)).toEqual(service.fingerprint(intent));
    expect(service.fingerprint({ ...intent, quantity: 2 })).not.toEqual(
      service.fingerprint(intent),
    );
    const providerKey = service.providerKey(
      'customer-id',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    );
    expect(providerKey).toMatch(/^[a-f0-9]{64}$/);
    expect(providerKey).not.toContain('customer-id');
  });
});
