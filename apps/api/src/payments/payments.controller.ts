import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { PaymentWebhookService } from './payment-webhook.service';
import { TestCheckoutService } from './test-checkout.service';
import { CustomerAuthGuard } from '../auth/customer-auth.guard';
import type { AuthenticatedRequest } from '../auth/customer-auth.guard';
import { PaymentProcessingService } from './payment-processing.service';
import { PaymentIdempotencyService } from './payment-idempotency.service';
import { PanelCheckoutService } from './panel-checkout.service';

@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly webhooks: PaymentWebhookService,
    private readonly processing: PaymentProcessingService,
    private readonly checkout: TestCheckoutService,
    private readonly idempotency: PaymentIdempotencyService,
    private readonly panelCheckout: PanelCheckoutService,
  ) {}

  @Get('panel-offers')
  panelOffers() {
    return this.panelCheckout.offers();
  }

  @Post('panel-checkout')
  @UseGuards(CustomerAuthGuard)
  createPanelCheckout(
    @Req() request: AuthenticatedRequest,
    @Body('planCode') planCode: string,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.panelCheckout.create(
      request.authenticatedUser!.id,
      request.authenticatedUser!.email,
      planCode,
      this.idempotency.normalizeKey(idempotencyKey),
    );
  }

  @Post('test-checkout')
  @UseGuards(CustomerAuthGuard)
  async testCheckout(
    @Req() request: AuthenticatedRequest,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const normalizedKey = this.idempotency.normalizeKey(idempotencyKey);
    return this.checkout.create(
      request.authenticatedUser!.id,
      request.authenticatedUser!.email,
      normalizedKey,
    );
  }

  @Post('test-checkout/confirm')
  @UseGuards(CustomerAuthGuard)
  confirmTestCheckout(
    @Req() request: AuthenticatedRequest,
    @Body('sessionId') sessionId?: string,
  ) {
    if (!sessionId) {
      throw new BadRequestException('Stripe Checkout Session is required');
    }
    return this.checkout.confirm(request.authenticatedUser!.id, sessionId);
  }

  @Post('webhook')
  @HttpCode(200)
  async webhook(
    @Req() request: RawBodyRequest<FastifyRequest>,
    @Headers('stripe-signature') signature?: string,
  ) {
    const event = this.webhooks.verify(
      request.rawBody ?? Buffer.alloc(0),
      signature,
    );
    const payment = this.webhooks.extract(event);
    if (!payment) return { accepted: false, ignored: true };
    const accepted = await this.webhooks.accept(payment);
    try {
      await this.processing.process(payment);
      await this.webhooks.markProcessed(payment.eventId);
    } catch (error) {
      await this.webhooks.markFailed(payment.eventId, error);
      throw error;
    }
    return { ...accepted, fulfilled: true };
  }
}
