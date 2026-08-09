import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { CredentialVaultService } from '../iptv/credential-vault.service';
import { InventoryService } from '../orders/inventory.service';

@Injectable()
export class TestCheckoutService {
  private readonly stripe: Stripe;
  constructor(
    private readonly database: DatabaseService,
    private readonly vault: CredentialVaultService,
    private readonly inventory: InventoryService,
    config: ConfigService,
  ) {
    this.stripe = new Stripe(config.get<string>('STRIPE_SECRET_KEY') ?? 'sk_test_unconfigured');
  }

  async create(userId: string, email?: string) {
    const configEmail = email?.trim().toLowerCase();
    if (!configEmail) throw new BadRequestException('Authenticated email is required');
    const result = await this.database.withTransaction(async (client) => {
      const provider = await client.query<{ id: string }>(
        `insert into app_private.iptv_providers (code, name, adapter_type, is_active)
         values ('local_test_provider', 'Local authorized IPTV test provider', 'xtream', true)
         on conflict (code) do update set is_active = true
         returning id`,
      );
      const host = process.env.TEST_IPTV_HOST;
      const username = process.env.TEST_IPTV_USERNAME;
      const password = process.env.TEST_IPTV_PASSWORD;
      if (!host || !username || !password) throw new ServiceUnavailableException('Local IPTV test credentials are not configured');
      const sealed = this.vault.seal({ type: 'xtream', host, username, password });
      await client.query(
        `insert into app_private.iptv_credentials
          (provider_id, source_type, status, credential_fingerprint,
           encrypted_payload_ciphertext, encrypted_payload_iv, encrypted_payload_auth_tag,
           encryption_key_version, username_hint, host_hint, provider_expires_at)
         values ($1, 'xtream', 'available', $2, $3, $4, $5, $6, $7, $8, now() + interval '30 days')
         on conflict (credential_fingerprint) do update
           set status = 'available', reserved_order_id = null, reserved_until = null,
               provider_expires_at = now() + interval '30 days'`,
        [provider.rows[0].id, sealed.fingerprint, sealed.ciphertext, sealed.iv, sealed.authTag, sealed.keyVersion, sealed.usernameHint, sealed.hostHint],
      );
      await client.query(
        `insert into app_private.profiles (id) values ($1) on conflict (id) do nothing`,
        [userId],
      );
      const orderId = randomUUID();
      await client.query(
        `insert into app_private.orders
          (id, user_id, plan_id, status, customer_email, locale, currency, amount_minor, plan_snapshot)
         values ($1, $2, (select id from app_private.plans where code = 'fake_xtream_30_days' limit 1),
                 'pending', $3, 'en', 'MAD', 9900,
                 '{"code":"local_xtream_test","test":true}'::jsonb)`,
        [orderId, userId, configEmail],
      );
      return orderId;
    });
    try {
      await this.inventory.reserveForCheckout(result, 30);
    } catch (error) {
      await this.database.query(
        `update app_private.orders
            set status = 'cancelled', cancelled_at = now(), updated_at = now()
          where id = $1 and status in ('pending', 'awaiting_payment')`,
        [result],
      );
      throw error;
    }
    const session = await this.stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: configEmail,
      line_items: [{ price_data: { currency: 'mad', product_data: { name: 'Crystal Stream IPTV test subscription' }, unit_amount: 9900 }, quantity: 1 }],
      metadata: { order_id: result },
      payment_intent_data: { metadata: { order_id: result } },
      success_url: 'http://localhost:3000/dashboard?payment=success',
      cancel_url: 'http://localhost:3000/manage-playlist?payment=cancelled',
    });
    return { orderId: result, checkoutUrl: session.url };
  }
}
