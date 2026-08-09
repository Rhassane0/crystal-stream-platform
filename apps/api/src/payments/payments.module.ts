import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { PaymentWebhookService } from './payment-webhook.service';
import { PaymentsController } from './payments.controller';
import { PaymentWorkerService } from './payment-worker.service';
import { TestCheckoutService } from './test-checkout.service';
import { IptvModule } from '../iptv/iptv.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [OrdersModule, IptvModule, AuthModule],
  controllers: [PaymentsController],
  providers: [PaymentWebhookService, PaymentWorkerService, TestCheckoutService],
  exports: [PaymentWebhookService],
})
export class PaymentsModule {}
