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
  device_switch_count: number;
  last_device_switch_at: Date | null;
}

export interface SubscriptionDeviceRow {
  id: string;
  subscription_id: string;
  name: string;
  platform: string;
  activated_at: Date;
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
    const [profileResult, subscriptionsResult, devicesResult, ordersResult] =
      await Promise.all([
        this.database.query<ProfileRow>(
          `select display_name, locale
           from app_private.profiles
          where id = $1`,
          [userId],
        ),
        this.database.query<SubscriptionRow>(
          `select s.id,
                case
                  when s.status = 'active' and s.ends_at <= now()
                    then 'expired'::text
                  else s.status::text
                end as status,
                s.starts_at, s.ends_at,
                p.name_ar as plan_name_ar, p.name_en as plan_name_en,
                p.max_devices, s.device_switch_count,
                s.last_device_switch_at
           from app_private.subscriptions s
           join app_private.plans p on p.id = s.plan_id
          where s.user_id = $1
          order by s.ends_at desc`,
          [userId],
        ),
        this.database.query<SubscriptionDeviceRow>(
          `select d.id, sd.subscription_id, d.name, d.platform::text as platform,
                sd.activated_at
           from app_private.subscription_devices sd
           join app_private.subscriptions s on s.id = sd.subscription_id
           join app_private.devices d on d.id = sd.device_id
          where s.user_id = $1
            and s.status = 'active'
            and s.ends_at > now()
            and sd.revoked_at is null
          order by sd.subscription_id, sd.activated_at, d.id`,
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

    const devicesBySubscription = new Map<string, SubscriptionDeviceRow[]>();
    for (const device of devicesResult.rows) {
      const devices = devicesBySubscription.get(device.subscription_id) ?? [];
      devices.push(device);
      devicesBySubscription.set(device.subscription_id, devices);
    }

    return {
      profile: profileResult.rows[0] ?? { display_name: null, locale: 'ar' },
      subscriptions: subscriptionsResult.rows.map((subscription) => ({
        ...subscription,
        devices: devicesBySubscription.get(subscription.id) ?? [],
      })),
      orders: ordersResult.rows.map((order) => ({
        ...order,
        amount_minor: Number(order.amount_minor),
      })),
    };
  }
}
