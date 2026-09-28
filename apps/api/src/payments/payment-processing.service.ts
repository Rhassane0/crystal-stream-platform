import { ConflictException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  FulfillmentResult,
  FulfillmentService,
} from '../orders/fulfillment.service';
import { VerifiedPaymentEvent } from './payment-webhook.service';
import { PanelProvisioningService } from '../orders/panel-provisioning.service';

@Injectable()
export class PaymentProcessingService {
  constructor(
    private readonly database: DatabaseService,
    private readonly fulfillment: FulfillmentService,
    private readonly panelProvisioning: PanelProvisioningService,
  ) {}

  async process(
    payment: VerifiedPaymentEvent,
    expectedUserId?: string,
  ): Promise<FulfillmentResult> {
    await this.database.withTransaction(async (client) => {
      const result = await client.query<{
        id: string;
        user_id: string | null;
        amount_minor: string;
        currency: string;
        status: string;
      }>(
        `select id, user_id, amount_minor, currency, status
           from app_private.orders where id = $1 for update`,
        [payment.orderId],
      );
      const order = result.rows[0];
      if (!order)
        throw new ConflictException('Payment references an unknown order');
      if (expectedUserId && order.user_id !== expectedUserId) {
        throw new ConflictException(
          'Checkout does not belong to this customer',
        );
      }
      if (
        Number(order.amount_minor) !== payment.amountMinor ||
        order.currency !== payment.currency
      ) {
        throw new ConflictException('Payment total does not match the order');
      }
      await client.query(
        `insert into app_private.payments
           (order_id, provider, provider_payment_id, status, currency, amount_minor, authorized_at, paid_at)
         values ($1, 'stripe', $2, 'paid', $3, $4, now(), now())
         on conflict (provider, provider_payment_id) do update
           set status = 'paid', paid_at = coalesce(app_private.payments.paid_at, now()), updated_at = now()`,
        [
          payment.orderId,
          payment.paymentId,
          payment.currency,
          payment.amountMinor,
        ],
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
    await this.panelProvisioning.provisionPaidOrder(payment.orderId);
    return this.fulfillment.fulfillPaidOrder(payment.orderId);
  }
}
