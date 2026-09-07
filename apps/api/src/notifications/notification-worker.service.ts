import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CredentialCryptoService } from '../iptv/security/credential-crypto.service';
import { AuditLogService } from '../audit/audit-log.service';
import { ResendEmailService } from './resend-email.service';
import { ConfigService } from '@nestjs/config';

interface NotificationRow {
  id: string;
  user_id: string | null;
  order_id: string | null;
  destination_ciphertext: Buffer;
  destination_iv: Buffer;
  destination_auth_tag: Buffer;
  encryption_key_version: number;
  starts_at: Date;
  ends_at: Date;
  encrypted_code_ciphertext: Buffer;
  encrypted_code_iv: Buffer;
  encrypted_code_auth_tag: Buffer;
  code_key_version: number;
}

@Injectable()
export class NotificationWorkerService
  implements OnModuleInit, OnModuleDestroy
{
  private timer?: NodeJS.Timeout;
  private readonly logger = new Logger(NotificationWorkerService.name);
  private stopped = false;
  private consecutiveFailures = 0;

  constructor(
    private readonly database: DatabaseService,
    private readonly crypto: CredentialCryptoService,
    private readonly email: ResendEmailService,
    private readonly audit: AuditLogService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    if (
      this.config.get<string>('BACKGROUND_WORKERS_ENABLED') !== 'false' &&
      this.config.get<string>('WORKER_ROLE') !== 'catalog' &&
      this.email.isConfigured()
    ) {
      this.stopped = false;
      this.schedule(0);
    }
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  async processOnce(): Promise<boolean> {
    const row = await this.claim();
    if (!row) return false;
    try {
      const destination = this.crypto.decrypt(
        {
          ciphertext: row.destination_ciphertext,
          iv: row.destination_iv,
          authTag: row.destination_auth_tag,
          keyVersion: row.encryption_key_version,
        },
        'notification-destination:v1',
      );
      const redemptionCode = this.crypto.decrypt(
        {
          ciphertext: row.encrypted_code_ciphertext,
          iv: row.encrypted_code_iv,
          authTag: row.encrypted_code_auth_tag,
          keyVersion: row.code_key_version,
        },
        'redemption-code:v1',
      );
      const messageId = await this.email.sendSubscriptionActivated({
        to: destination,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        redemptionCode,
      });
      await this.database.query(
        `update app_private.notification_outbox
            set status = 'sent', sent_at = now(), provider_message_id = $2,
                locked_at = null, last_error = null, updated_at = now()
          where id = $1`,
        [row.id, messageId],
      );
      await this.audit.record({
        actorKind: 'system',
        action: 'notification.sent',
        resourceType: 'notification',
        resourceId: row.id,
        metadata: { channel: 'email', template: 'subscription_activated' },
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Notification failed';
      await this.database.query(
        `update app_private.notification_outbox
            set status = 'failed', locked_at = null,
                available_at = now() + make_interval(secs => least(3600, (2 ^ least(attempts, 8)) * 30)),
                last_error = $2, updated_at = now()
          where id = $1`,
        [row.id, message.slice(0, 500)],
      );
    }
    return true;
  }

  private async claim(): Promise<NotificationRow | null> {
    const result = await this.database.query<NotificationRow>(
      `with candidate as (
         select id from app_private.notification_outbox
          where channel = 'email'
            and template_key = 'subscription_activated'
            and status in ('pending', 'failed')
            and available_at <= now()
            and (locked_at is null or locked_at < now() - interval '5 minutes')
            and attempts < 8
          order by available_at, created_at
          for update skip locked limit 1
       )
       update app_private.notification_outbox n
          set status = 'processing', locked_at = now(), attempts = attempts + 1, updated_at = now()
         from candidate
        where n.id = candidate.id
       returning n.id, n.user_id, n.order_id, n.destination_ciphertext,
                 n.destination_iv, n.destination_auth_tag, n.encryption_key_version,
                 (select s.starts_at from app_private.subscriptions s where s.order_id = n.order_id),
                 (select s.ends_at from app_private.subscriptions s where s.order_id = n.order_id),
                 (select r.encrypted_code_ciphertext from app_private.redemption_codes r join app_private.subscriptions s on s.id = r.subscription_id where s.order_id = n.order_id order by r.created_at desc limit 1),
                 (select r.encrypted_code_iv from app_private.redemption_codes r join app_private.subscriptions s on s.id = r.subscription_id where s.order_id = n.order_id order by r.created_at desc limit 1),
                 (select r.encrypted_code_auth_tag from app_private.redemption_codes r join app_private.subscriptions s on s.id = r.subscription_id where s.order_id = n.order_id order by r.created_at desc limit 1),
                 (select r.encryption_key_version from app_private.redemption_codes r join app_private.subscriptions s on s.id = r.subscription_id where s.order_id = n.order_id order by r.created_at desc limit 1) as code_key_version`,
    );
    return result.rows[0] ?? null;
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.runScheduled(), delayMs);
  }

  private async runScheduled(): Promise<void> {
    let nextDelay = 1_000;
    try {
      await this.processOnce();
      this.consecutiveFailures = 0;
    } catch (error) {
      this.consecutiveFailures += 1;
      nextDelay = Math.min(
        30_000,
        1_000 * 2 ** Math.min(this.consecutiveFailures - 1, 5),
      );
      if (
        this.consecutiveFailures === 1 ||
        this.consecutiveFailures % 5 === 0
      ) {
        this.logger.warn(
          `Notification worker unavailable; retrying in ${nextDelay}ms (${this.errorKind(error)})`,
        );
      }
    } finally {
      this.schedule(nextDelay);
    }
  }

  private errorKind(error: unknown): string {
    if (!error || typeof error !== 'object') return 'unknown_error';
    const code = 'code' in error ? String(error.code) : undefined;
    return code?.replace(/[^A-Z0-9_-]/gi, '').slice(0, 40) || 'worker_error';
  }
}
