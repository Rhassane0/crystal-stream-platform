import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  IsIn,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AdminAuthGuard } from '../auth/admin-auth.guard';
import { DatabaseService } from '../database/database.service';
import { Neo4kPanelClient } from '../iptv/neo4k-panel.client';

class PanelPlanInput {
  @Matches(/^[a-z0-9][a-z0-9_-]{2,63}$/)
  code!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  nameEn!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  nameAr!: string;

  @IsIn([1, 3, 6, 12])
  months!: 1 | 3 | 6 | 12;

  @Matches(/^[0-9]+$/)
  bouquetId!: string;

  @IsInt()
  @Min(1)
  @Max(100000000)
  amountMinor!: number;

  @Matches(/^[A-Z]{3}$/)
  currency!: string;
}

@Controller('admin')
@UseGuards(AdminAuthGuard)
export class AdminController {
  constructor(
    private readonly database: DatabaseService,
    private readonly panel: Neo4kPanelClient,
  ) {}

  @Post('plans')
  async savePlan(@Body() input: PanelPlanInput) {
    if (input.code.startsWith('staging_'))
      throw new BadRequestException('Reserved plan code');
    const bouquet = (await this.panel.bouquets()).find(
      (item) => item.id === input.bouquetId,
    );
    if (!bouquet)
      throw new BadRequestException('Bouquet is not available in Neo4K');
    await this.database.withTransaction(async (client) => {
      const plan = await client.query<{ id: string }>(
        `insert into app_private.plans
           (code, name_ar, name_en, duration_days, max_devices, max_connections, is_active)
         values ($1, $2, $3, $4, 1, 1, true)
         on conflict (code) do update set name_ar = excluded.name_ar,
           name_en = excluded.name_en, duration_days = excluded.duration_days,
           is_active = true, updated_at = now()
         returning id`,
        [
          input.code,
          input.nameAr.trim(),
          input.nameEn.trim(),
          { 1: 30, 3: 90, 6: 180, 12: 365 }[input.months],
        ],
      );
      const planId = plan.rows[0].id;
      await client.query(
        `update app_private.plan_prices set is_active = false, updated_at = now()
          where plan_id = $1 and country_code is null and currency <> $2`,
        [planId, input.currency],
      );
      await client.query(
        `insert into app_private.plan_prices
           (plan_id, country_code, currency, amount_minor, is_active)
         values ($1, null, $2, $3, true)
         on conflict (plan_id, country_code, currency) do update set
           amount_minor = excluded.amount_minor, is_active = true,
           updated_at = now()`,
        [planId, input.currency, input.amountMinor],
      );
      await client.query(
        `insert into app_private.panel_plan_mappings
           (plan_id, bouquet_id, duration_months, enabled)
         values ($1, $2, $3, true)
         on conflict (plan_id) do update set
           bouquet_id = excluded.bouquet_id,
           duration_months = excluded.duration_months,
           enabled = true, updated_at = now()`,
        [planId, input.bouquetId, input.months],
      );
    });
    return { code: input.code, bouquetId: input.bouquetId, active: true };
  }

  @Get('overview')
  async overview() {
    const [orders, subscriptions, plans, attempts, totals, reseller, bouquets] =
      await Promise.all([
        this.database.query<{
          id: string;
          status: string;
          customer_email: string;
          currency: string;
          amount_minor: string;
          created_at: Date;
          plan_name: string;
          plan_name_ar: string;
        }>(
          `select o.id, o.status::text, o.customer_email, o.currency, o.amount_minor,
                o.created_at, p.name_en as plan_name, p.name_ar as plan_name_ar
           from app_private.orders o join app_private.plans p on p.id = o.plan_id
          order by o.created_at desc limit 25`,
        ),
        this.database.query<{
          id: string;
          status: string;
          user_id: string;
          ends_at: Date;
          plan_name: string;
          plan_name_ar: string;
        }>(
          `select s.id, s.status::text, s.user_id, s.ends_at,
                  p.name_en as plan_name, p.name_ar as plan_name_ar
           from app_private.subscriptions s join app_private.plans p on p.id = s.plan_id
          order by s.created_at desc limit 25`,
        ),
        this.database.query<{
          code: string;
          name_en: string;
          name_ar: string;
          duration_days: number;
          is_active: boolean;
          amount_minor: string | null;
          currency: string | null;
          duration_months: number | null;
          bouquet_id: string | null;
        }>(
          `select p.code, p.name_en, p.name_ar, p.duration_days, p.is_active,
                  pp.amount_minor, pp.currency, m.duration_months, m.bouquet_id
             from app_private.plans p
             join app_private.plan_prices pp on pp.plan_id = p.id
                  and pp.country_code is null and pp.is_active = true
             join app_private.panel_plan_mappings m on m.plan_id = p.id
                  and m.enabled = true
            where p.is_active = true
            order by p.created_at desc limit 50`,
        ),
        this.database.query<{
          order_id: string;
          status: string;
          created_at: Date;
        }>(
          `select order_id, status, created_at
             from app_private.panel_provisioning_attempts
            order by created_at desc limit 25`,
        ),
        this.database.query<{
          active_subscriptions: string;
          completed_panel_lines: string;
        }>(
          `select
             (select count(*) from app_private.subscriptions
               where status = 'active' and ends_at > now()) as active_subscriptions,
             (select count(*) from app_private.panel_provisioning_attempts
               where status = 'completed') as completed_panel_lines`,
        ),
        this.panel.reseller().catch(() => null),
        this.panel.bouquets().catch(() => null),
      ]);
    return {
      panel: {
        connected: reseller !== null && bouquets !== null,
        credits: reseller?.credits ?? null,
        enabled: reseller?.enabled ?? null,
        bouquets: bouquets ?? [],
      },
      plans: plans.rows,
      totals: {
        activeSubscriptions: Number(totals.rows[0]?.active_subscriptions ?? 0),
        completedPanelLines: Number(totals.rows[0]?.completed_panel_lines ?? 0),
      },
      provisioning: attempts.rows,
      orders: orders.rows.map((order) => ({
        ...order,
        amount_minor: Number(order.amount_minor),
      })),
      subscriptions: subscriptions.rows,
    };
  }
}
