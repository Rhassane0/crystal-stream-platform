import { Injectable, PayloadTooLargeException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export type AuditActorKind = 'customer' | 'admin' | 'system';

export interface AuditEvent {
  actorUserId?: string;
  actorKind: AuditActorKind;
  action: string;
  resourceType: string;
  resourceId?: string;
  ipHash?: Buffer;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditLogService {
  private static readonly MAX_METADATA_BYTES = 64 * 1024;

  constructor(private readonly database: DatabaseService) {}

  async record(event: AuditEvent): Promise<void> {
    const metadata = this.sanitize(event.metadata ?? {});
    const encodedMetadata = JSON.stringify(metadata);
    if (
      Buffer.byteLength(encodedMetadata, 'utf8') >
      AuditLogService.MAX_METADATA_BYTES
    ) {
      throw new PayloadTooLargeException('Audit metadata is too large');
    }
    await this.database.query(
      `insert into app_private.audit_log
         (actor_user_id, actor_kind, action, resource_type, resource_id,
          ip_hash, user_agent, metadata)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
      [
        event.actorUserId ?? null,
        event.actorKind,
        event.action,
        event.resourceType,
        event.resourceId ?? null,
        event.ipHash ?? null,
        event.userAgent?.slice(0, 512) ?? null,
        encodedMetadata,
      ],
    );
  }

  private sanitize(value: unknown): unknown {
    if (Array.isArray(value)) return value.map((entry) => this.sanitize(entry));
    if (typeof value === 'string') return this.sanitizeString(value);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(
          ([key]) =>
            !/(password|secret|token|ciphertext|auth.?tag|private.?key)/i.test(
              key,
            ),
        )
        .map(([key, entry]) => [key, this.sanitize(entry)]),
    );
  }

  private sanitizeString(value: string): string {
    if (/(?:sk_|pk_|whsec_|re_)[A-Za-z0-9_]+/i.test(value)) return '[REDACTED]';
    if (/[?&](?:username|password|token|api_?key|secret)=/i.test(value))
      return '[REDACTED]';
    try {
      const url = new URL(value);
      if (/^\/(?:live|movie|series)\/[^/]+\/[^/]+\//.test(url.pathname)) {
        return '[REDACTED]';
      }
    } catch {
      // Non-URL metadata is allowed after the explicit secret-pattern checks.
    }
    return value;
  }
}
