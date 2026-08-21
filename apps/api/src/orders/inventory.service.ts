import {
  ConflictException,
  Injectable,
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

@Injectable()
export class InventoryService {
  constructor(private readonly database: DatabaseService) {}

  async reserveForCheckout(
    orderId: string,
    minutes = 15,
    minimumProviderValidityMinutes = 7 * 24 * 60,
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
          `select id
             from app_private.iptv_credentials
            where status = 'available'
              and (provider_expires_at is null or provider_expires_at > now() + make_interval(mins => $1))
            order by provider_expires_at asc nulls last, created_at asc
            for update skip locked
            limit 1`,
          [minimumProviderValidityMinutes],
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
