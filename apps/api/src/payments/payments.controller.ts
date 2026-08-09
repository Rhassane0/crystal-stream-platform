import { Controller, Headers, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { PaymentWebhookService } from './payment-webhook.service';
import { TestCheckoutService } from './test-checkout.service';
import { CustomerAuthGuard } from '../auth/customer-auth.guard';
import type { AuthenticatedRequest } from '../auth/customer-auth.guard';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly webhooks: PaymentWebhookService, private readonly checkout: TestCheckoutService) {}

  @Post('test-checkout')
  @UseGuards(CustomerAuthGuard)
  async testCheckout(@Req() request: AuthenticatedRequest) {
    try {
      return await this.checkout.create(request.authenticatedUser!.id, request.authenticatedUser!.email);
    } catch (error) {
      console.error('Test checkout failed', error);
      throw error;
    }
  }

  @Post('webhook')
  @HttpCode(200)
  async webhook(
    @Req() request: RawBodyRequest<FastifyRequest>,
    @Headers('stripe-signature') signature?: string,
  ) {
    const event = this.webhooks.verify(request.rawBody ?? Buffer.alloc(0), signature);
    const payment = this.webhooks.extract(event);
    if (!payment) return { accepted: false, ignored: true };
    return this.webhooks.accept(payment);
  }
}
