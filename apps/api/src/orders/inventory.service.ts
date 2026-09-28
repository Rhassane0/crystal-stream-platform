import {
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

interface OrderRow {
  id: string;
  status: string;
}

interface CredentialRow {
  id: string;
}

/** Order states in which a reserved credential may be reclaimed. 'paid',
 * 'fulfilling' and 'fulfilled' are deliberately absent: fulfillment still needs
 * the credential those orders are holding. */
const RECLAIMABLE_ORDER_STATUSES = [
  'pending',
  'awaiting_payment',
  'cancelled',
  'failed',
  'refunded',
];

/** Minutes past reserved_until before an abandoned reservation is reclaimed.
 * Generous on purpose: fulfillment's lockCredential matches on reserved_order_id
 * without checking reserved_until, so a payment that arrives after the window
 * still completes. Reclaiming at expiry would race that and could take a
 * credential away from someone whose webhook was merely slow. */
const RECLAIM_GRACE_MINUTES = 60;

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);

  constructor(private readonly database: DatabaseService) {}

  /**
   * Returns abandoned checkout reservations to the pool.
   *
   * A credential is only reclaimed when its reservation lapsed at least
   * [graceMinutes] ago, its order is in a non-fulfilling state, and no payment
   * for that order ever reached 'paid'. Those three conditions together mean
   * nobody is waiting on it.
   *
   * Uses `for update ... skip locked` so concurrent callers divide the work
   * instead of blocking each other.
   *
   * @returns how many credentials were returned to the pool
   */
  async releaseExpiredReservations(
    limit = 100,
    graceMinutes = RECLAIM_GRACE_MINUTES,
  ): Promise<number> {
    const result = await this.database.query<CredentialRow>(
      `update app_private.iptv_credentials
          set status = 'available',
              reserved_order_id = null,
              reserved_until = null,
              updated_at = now()
        where id in (
          select c.id
            from app_private.iptv_credentials c
            join app_private.orders o on o.id = c.reserved_order_id
           where c.status = 'reserved'
             and c.reserved_until is not null
             and c.reserved_until <= now() - make_interval(mins => $1)
             and o.status = any($2::app_private.order_status[])
             and not exists (
               select 1
                 from app_private.payments p
                where p.order_id = o.id
                  and p.status = 'paid'
             )
           order by c.reserved_until
             for update of c skip locked
           limit $3
        )
        returning id`,
      [graceMinutes, RECLAIMABLE_ORDER_STATUSES, limit],
    );
    return result.rowCount ?? 0;
  }

  async reserveForCheckout(
    orderId: string,
    minutes = 15,
    minimumProviderValidityMinutes = 7 * 24 * 60,
    providerCode?: string,
  ): Promise<string> {
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 60) {
      throw new ConflictException('Invalid checkout reservation duration');
    }
    if (
      !Number.isInteger(minimumProviderValidityMinutes) ||
      minimumProviderValidityMinutes < 5
    ) {
      throw new ConflictException('Invalid provider validity requirement');
    }

    // Reclaim abandoned reservations before allocating, so the pool self-heals
    // without a scheduled job — which serverless deployments do not get for
    // free. Deliberately outside the transaction below: housekeeping must never
    // lengthen the lock a buyer is waiting on, and must never fail a checkout.
    try {
      const reclaimed = await this.releaseExpiredReservations();
      if (reclaimed > 0) {
        this.logger.log(
          `Reclaimed ${reclaimed} expired credential reservation(s)`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Could not reclaim expired reservations: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    return this.database.withTransaction(async (client) => {
      const orderResult = await client.query<OrderRow>(
        `select id, status
           from app_private.orders
          where id = $1
          for update`,
        [orderId],
      );
      const order = orderResult.rows[0];
      if (!order || !['pending', 'awaiting_payment'].includes(order.status)) {
        throw new ConflictException('Order cannot enter checkout');
      }

      const alreadyReserved = await client.query<CredentialRow>(
        `select id
           from app_private.iptv_credentials
          where reserved_order_id = $1
            and status = 'reserved'
            and reserved_until > now()
          for update`,
        [orderId],
      );

      let credentialId = alreadyReserved.rows[0]?.id;
      if (!credentialId) {
        const available = await client.query<CredentialRow>(
          `select c.id
             from app_private.iptv_credentials c
             join app_private.iptv_providers p on p.id = c.provider_id
            where c.status = 'available'
              and ($2::text is null or p.code = $2)
              and (c.provider_expires_at is null or c.provider_expires_at > now() + make_interval(mins => $1))
            order by c.provider_expires_at asc nulls last, c.created_at asc
            for update skip locked
            limit 1`,
          [minimumProviderValidityMinutes, providerCode ?? null],
        );
        credentialId = available.rows[0]?.id;
      }

      if (!credentialId) {
        throw new ServiceUnavailableException(
          'IPTV inventory is currently unavailable',
        );
      }

      await client.query(
        `update app_private.iptv_credentials
            set status = 'reserved',
                reserved_order_id = $1,
                reserved_until = now() + make_interval(mins => $3),
                updated_at = now()
          where id = $2`,
        [orderId, credentialId, minutes],
      );
      await client.query(
        `update app_private.orders
            set status = 'awaiting_payment',
                checkout_expires_at = now() + make_interval(mins => $2),
                updated_at = now()
          where id = $1`,
        [orderId, minutes],
      );

      return credentialId;
    });
  }
}
