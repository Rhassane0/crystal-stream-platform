import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';

export interface PurchaseIntent {
  provider: string;
  planCode: string;
  amountMinor: number;
  currency: string;
  quantity: number;
  customerReference: string;
}

@Injectable()
export class PaymentIdempotencyService {
  normalizeKey(value?: string): string {
    if (
      !value ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value,
      )
    ) {
      throw new BadRequestException(
        'A valid UUID Idempotency-Key header is required',
      );
    }
    return value.toLowerCase();
  }

  fingerprint(intent: PurchaseIntent): Buffer {
    return createHash('sha256')
      .update(JSON.stringify({ version: 1, ...intent }))
      .digest();
  }

  providerKey(
    userId: string,
    idempotencyKey: string,
    operation = 'checkout',
  ): string {
    return createHash('sha256')
      .update(`${operation}:v1:${userId}:${idempotencyKey}`)
      .digest('hex');
  }
}
