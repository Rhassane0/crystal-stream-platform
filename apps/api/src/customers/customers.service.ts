import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export interface ProfileRow {
  display_name: string | null;
  locale: 'ar' | 'en';
}

export interface SubscriptionRow {
  id: string;
  status: string;
  starts_at: Date;
  ends_at: Date;
  plan_name_ar: string;
  plan_name_en: string;
  max_devices: number;
  device_name: string | null;
  device_platform: string | null;
  activated_at: Date | null;
}

export interface OrderRow {
  id: string;
  status: string;
  currency: string;
  amount_minor: string;
  paid_at: Date | null;
  fulfilled_at: Date | null;
  created_at: Date;
  plan_name_ar: string;
  plan_name_en: string;
}

@Injectable()
export class CustomersService {
  constructor(private readonly database: DatabaseService) {}

  async getDashboard(userId: string) {
    const [profileResult, subscriptionsResult, ordersResult] = await Promise.all([
      this.database.query<ProfileRow>(
        `select display_name, locale
           from app_private.profiles
          where id = $1`,
        [userId],
      ),
      this.database.query<SubscriptionRow>(
        `select s.id, s.status, s.starts_at, s.ends_at,
                p.name_ar as plan_name_ar, p.name_en as plan_name_en,
                p.max_devices, d.name as device_name, d.platform::text as device_platform,
                sd.activated_at
           from app_private.subscriptions s
           join app_private.plans p on p.id = s.plan_id
           left join app_private.subscription_devices sd
             on sd.subscription_id = s.id and sd.revoked_at is null
           left join app_private.devices d on d.id = sd.device_id
          where s.user_id = $1
          order by s.ends_at desc`,
        [userId],
      ),
      this.database.query<OrderRow>(
        `select o.id, o.status, o.currency, o.amount_minor, o.paid_at, o.fulfilled_at,
                o.created_at, p.name_ar as plan_name_ar, p.name_en as plan_name_en
           from app_private.orders o
           join app_private.plans p on p.id = o.plan_id
          where o.user_id = $1
          order by o.created_at desc
          limit 50`,
        [userId],
      ),
    ]);

    return {
      profile: profileResult.rows[0] ?? { display_name: null, locale: 'ar' },
      subscriptions: subscriptionsResult.rows,
      orders: ordersResult.rows.map((order) => ({
        ...order,
        amount_minor: Number(order.amount_minor),
      })),
    };
  }
}
