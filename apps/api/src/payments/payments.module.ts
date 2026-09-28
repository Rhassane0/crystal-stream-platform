import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { PaymentWebhookService } from './payment-webhook.service';
import { PaymentsController } from './payments.controller';
import { PaymentWorkerService } from './payment-worker.service';
import { TestCheckoutService } from './test-checkout.service';
import { PaymentProcessingService } from './payment-processing.service';
import { IptvModule } from '../iptv/iptv.module';
import { AuthModule } from '../auth/auth.module';
import { PaymentIdempotencyService } from './payment-idempotency.service';
import { PanelCheckoutService } from './panel-checkout.service';

@Module({
  imports: [OrdersModule, IptvModule, AuthModule],
  controllers: [PaymentsController],
  providers: [
    PaymentWebhookService,
    PaymentProcessingService,
    PaymentWorkerService,
    TestCheckoutService,
    PaymentIdempotencyService,
    PanelCheckoutService,
  ],
  exports: [PaymentWebhookService],
})
export class PaymentsModule {}
