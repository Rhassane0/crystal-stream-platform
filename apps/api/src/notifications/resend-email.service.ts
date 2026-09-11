import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

export interface SubscriptionEmail {
  to: string;
  startsAt: Date;
  endsAt: Date;
  redemptionCode: string;
}

@Injectable()
export class ResendEmailService {
  private readonly client?: Resend;
  private readonly from: string;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('RESEND_API_KEY');
    if (config.get<string>('EMAIL_PROVIDER') === 'resend' && apiKey) {
      this.client = new Resend(apiKey);
    }
    this.from = config.get<string>('EMAIL_FROM') ?? 'onboarding@resend.dev';
  }

  isConfigured(): boolean {
    return Boolean(this.client);
  }

  async sendSubscriptionActivated(message: SubscriptionEmail): Promise<string> {
    if (!this.client)
      throw new ServiceUnavailableException('Email provider is disabled');
    const { data, error } = await this.client.emails.send({
      from: `+Nova <${this.from}>`,
      to: [message.to],
      subject: 'Your +Nova subscription is active',
      text: [
        'Your payment was verified and your subscription is active.',
        `Starts: ${message.startsAt.toISOString()}`,
        `Renews/expires: ${message.endsAt.toISOString()}`,
        `Activation code: ${message.redemptionCode}`,
        'Sign in to +Nova on your phone or TV with your account email and password. The device is registered automatically.',
      ].join('\n\n'),
    });
    if (error || !data?.id) {
      throw new ServiceUnavailableException('Email delivery failed');
    }
    return data.id;
  }
}
