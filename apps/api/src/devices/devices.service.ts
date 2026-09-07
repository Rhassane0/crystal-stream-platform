import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service';
import { PlayerSessionStore } from '../sessions/player-session-store.service';
import { CatalogQueueService } from '../iptv/catalog-queue.service';
import { PerformanceTelemetryService } from '../observability/performance-telemetry.service';
import {
  deriveDeviceIdentity,
  generateSessionToken,
  hashDeviceKey,
  normalizeDeviceKey,
  normalizeVirtualMac,
} from './device-identity';
import {
  ActivateDeviceDto,
  BootstrapDeviceDto,
  DeviceCredentialsDto,
} from './devices.dto';

interface DeviceRow {
  id: string;
  virtual_mac: string;
}

interface SubscriptionRow {
  id: string;
  ends_at: Date;
  max_devices: number;
  source_type: 'xtream' | 'm3u' | 'direct_url';
}

interface ActiveBindingRow {
  id: string;
  subscription_id: string;
  device_id: string;
  user_id: string;
  activated_at: Date;
}

interface BindingRow {
  id: string;
  subscription_id: string;
  device_id: string;
  user_id: string;
  ends_at: Date;
  source_type: 'xtream' | 'm3u' | 'direct_url';
}

@Injectable()
export class DevicesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly playerSessions: PlayerSessionStore,
    private readonly catalogQueue: CatalogQueueService,
    private readonly performance: PerformanceTelemetryService,
  ) {}

  async bootstrap(input: BootstrapDeviceDto) {
    if (
      !(await this.playerSessions.consumeRateLimit(
        'bootstrap',
        input.installationId,
        20,
        60,
      ))
    ) {
      throw new HttpException(
        'Too many device registration attempts',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const identity = deriveDeviceIdentity(input.installationId);
    const result = await this.database.query<DeviceRow>(
      `insert into app_private.devices (
         platform, name, identifier_hash, virtual_mac, device_key_hash,
         app_version, os_version, last_seen_at
       ) values ($1, $2, $3, $4, $5, $6, $7, now())
       on conflict (identifier_hash) do update
         set platform = excluded.platform,
             name = excluded.name,
             virtual_mac = excluded.virtual_mac,
             device_key_hash = excluded.device_key_hash,
             app_version = excluded.app_version,
             os_version = excluded.os_version,
             last_seen_at = now(),
             revoked_at = null,
             updated_at = now()
       returning id, virtual_mac`,
      [
        input.platform,
        input.name,
        identity.identifierHash,
        identity.virtualMac,
        identity.deviceKeyHash,
        input.appVersion ?? null,
        input.osVersion ?? null,
      ],
    );

    return {
      deviceId: result.rows[0].id,
      virtualMac: result.rows[0].virtual_mac,
      deviceKey: identity.deviceKey,
    };
  }

  async activateForUser(userId: string, input: ActivateDeviceDto) {
    if (
      !(await this.playerSessions.consumeRateLimit(
        'activation',
        userId,
        10,
        60,
      ))
    ) {
      throw new HttpException(
        'Too many device activation attempts',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const activation = await this.database.withTransaction(async (client) => {
      await this.ensureProfile(client, userId);
      const device = await this.lockDevice(client, input);
      const subscriptions = await client.query<SubscriptionRow>(
        `select s.id, s.ends_at, p.max_devices, c.source_type
           from app_private.subscriptions s
           join app_private.plans p on p.id = s.plan_id
           join app_private.orders o on o.id = s.order_id
           join app_private.iptv_credentials c on c.id = s.credential_id
          where s.user_id = $1
            and ($2::uuid is null or s.id = $2)
            and s.status = 'active'
            and s.starts_at <= now()
            and s.ends_at > now()
            and o.status = 'fulfilled'
            and c.status in ('assigned', 'active')
            and (c.provider_expires_at is null or c.provider_expires_at > now())
          order by s.ends_at asc
          for update of s, c
          limit 2`,
        [userId, input.subscriptionId ?? null],
      );

      if (subscriptions.rows.length === 0) {
        throw new ConflictException(
          'No valid paid IPTV subscription is available',
        );
      }
      if (!input.subscriptionId && subscriptions.rows.length > 1) {
        throw new ConflictException('Subscription selection is required');
      }
      const subscription = subscriptions.rows[0];

      const activeBindings = await client.query<ActiveBindingRow>(
        `select sd.id, sd.subscription_id, sd.device_id, s.user_id, sd.activated_at
           from app_private.subscription_devices sd
           join app_private.subscriptions s on s.id = sd.subscription_id
          where sd.revoked_at is null
            and (sd.subscription_id = $1 or sd.device_id = $2)
          order by sd.subscription_id, sd.activated_at, sd.id
          for update of sd`,
        [subscription.id, device.id],
      );
      const currentBinding = activeBindings.rows.find(
        (binding) =>
          binding.subscription_id === subscription.id &&
          binding.device_id === device.id,
      );
      const bindingsOnOtherSubscriptions = activeBindings.rows.filter(
        (binding) =>
          binding.device_id === device.id &&
          binding.subscription_id !== subscription.id,
      );
      const otherDevicesOnSubscription = activeBindings.rows.filter(
        (binding) =>
          binding.subscription_id === subscription.id &&
          binding.device_id !== device.id,
      );
      const overflowCount = Math.max(
        0,
        otherDevicesOnSubscription.length - (subscription.max_devices - 1),
      );
      const bindingsToRevoke = [
        ...bindingsOnOtherSubscriptions,
        ...otherDevicesOnSubscription.slice(0, overflowCount),
      ].filter(
        (binding, index, bindings) =>
          bindings.findIndex((candidate) => candidate.id === binding.id) ===
          index,
      );
      const revokedBindingIds = bindingsToRevoke.map((binding) => binding.id);
      if (revokedBindingIds.length > 0) {
        await client.query(
          `update app_private.device_sessions
              set revoked_at = now(), revoke_reason = 'device_replaced'
            where subscription_device_id = any($1::uuid[])
              and revoked_at is null`,
          [revokedBindingIds],
        );
        await client.query(
          `update app_private.subscription_devices
              set revoked_at = now(), revoke_reason = 'device_replaced'
            where id = any($1::uuid[])`,
          [revokedBindingIds],
        );
      }

      await client.query(
        `update app_private.devices
            set user_id = $1, claimed_at = coalesce(claimed_at, now()),
                last_seen_at = now(), updated_at = now()
          where id = $2`,
        [userId, device.id],
      );
      const bindingId = currentBinding
        ? (
            await client.query<{ id: string }>(
              `update app_private.subscription_devices
                  set last_verified_at = now()
                where id = $1
                returning id`,
              [currentBinding.id],
            )
          ).rows[0].id
        : (
            await client.query<{ id: string }>(
              `insert into app_private.subscription_devices (
                 subscription_id, device_id, activated_by_user_id
               ) values ($1, $2, $3)
               returning id`,
              [subscription.id, device.id, userId],
            )
          ).rows[0].id;

      return {
        status: 'active' as const,
        subscriptionId: subscription.id,
        deviceId: device.id,
        bindingId,
        disconnectedDevices: bindingsToRevoke.length,
        expiresAt: subscription.ends_at,
        sourceType: subscription.source_type,
        revokedDevices: bindingsToRevoke.map((binding) => ({
          accountId: binding.user_id,
          deviceId: binding.device_id,
        })),
      };
    });
    await Promise.all(
      activation.revokedDevices.map(({ accountId, deviceId }) =>
        this.playerSessions.revokeDevice(
          accountId,
          deviceId,
          'device_replaced',
        ),
      ),
    );
    return {
      status: activation.status,
      subscriptionId: activation.subscriptionId,
      deviceId: activation.deviceId,
      bindingId: activation.bindingId,
      disconnectedDevices: activation.disconnectedDevices,
      expiresAt: activation.expiresAt,
      sourceType: activation.sourceType,
    };
  }

  async issueSession(userId: string | undefined, input: DeviceCredentialsDto) {
    const started = Date.now();
    if (
      !(await this.playerSessions.consumeRateLimit(
        'issue-session',
        userId ?? input.virtualMac,
        10,
        60,
      ))
    ) {
      throw new HttpException(
        'Too many player session attempts',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const issued = await this.database.withTransaction(async (client) => {
      const device = await this.lockDevice(client, input);
      const bindingResult = await client.query<BindingRow>(
        `select sd.id, sd.subscription_id, sd.device_id, s.user_id, s.ends_at, c.source_type
           from app_private.subscription_devices sd
           join app_private.subscriptions s on s.id = sd.subscription_id
           join app_private.orders o on o.id = s.order_id
           join app_private.iptv_credentials c on c.id = s.credential_id
          where sd.device_id = $1
            and ($2::uuid is null or s.user_id = $2)
            and sd.revoked_at is null
            and s.status = 'active'
            and s.starts_at <= now()
            and s.ends_at > now()
            and o.status = 'fulfilled'
            and c.status in ('assigned', 'active')
            and (c.provider_expires_at is null or c.provider_expires_at > now())
          for update of sd, s, c`,
        [device.id, userId],
      );
      const binding = bindingResult.rows[0];
      if (!binding) {
        throw new ConflictException('Device is not activated');
      }

      await client.query(
        `update app_private.device_sessions
            set revoked_at = now(), revoke_reason = 'session_rotated'
          where subscription_device_id = $1 and revoked_at is null`,
        [binding.id],
      );
      const token = generateSessionToken();
      const session = await client.query<{ expires_at: Date }>(
        `insert into app_private.device_sessions (
           subscription_device_id, token_hash, expires_at
         ) values ($1, $2, least($3::timestamptz, now() + interval '30 days'))
         returning expires_at`,
        [binding.id, token.hash, binding.ends_at],
      );
      await client.query(
        `update app_private.devices set last_seen_at = now(), updated_at = now() where id = $1`,
        [device.id],
      );

      return {
        status: 'active' as const,
        accessToken: token.raw,
        expiresAt: session.rows[0].expires_at,
        accountId: binding.user_id,
        subscriptionId: binding.subscription_id,
        deviceId: binding.device_id,
        sourceType: binding.source_type,
      };
    });
    await this.playerSessions.activate(issued.accessToken, {
      accountId: issued.accountId,
      deviceId: issued.deviceId,
      subscriptionId: issued.subscriptionId,
      expiresAt: issued.expiresAt,
    });
    await this.catalogQueue.enqueue({
      accountId: issued.accountId,
      deviceId: issued.deviceId,
      subscriptionId: issued.subscriptionId,
      expiresAt: issued.expiresAt,
    });
    await this.performance.record('login', Date.now() - started, 'success');
    return {
      status: issued.status,
      accessToken: issued.accessToken,
      expiresAt: issued.expiresAt,
      accountId: issued.accountId,
      subscriptionId: issued.subscriptionId,
      sourceType: issued.sourceType,
    };
  }

  private ensureProfile(client: PoolClient, userId: string): Promise<unknown> {
    return client.query(
      `insert into app_private.profiles (id)
       values ($1)
       on conflict (id) do nothing`,
      [userId],
    );
  }

  private async lockDevice(
    client: PoolClient,
    input: DeviceCredentialsDto,
  ): Promise<DeviceRow> {
    let virtualMac: string;
    let deviceKey: string;
    try {
      virtualMac = normalizeVirtualMac(input.virtualMac);
      deviceKey = normalizeDeviceKey(input.deviceKey);
    } catch {
      throw new UnauthorizedException('Invalid device credentials');
    }
    const result = await client.query<DeviceRow>(
      `select id, virtual_mac
         from app_private.devices
        where virtual_mac = $1 and device_key_hash = $2 and revoked_at is null
        for update`,
      [virtualMac, hashDeviceKey(deviceKey)],
    );
    if (!result.rows[0]) {
      throw new NotFoundException('Device was not registered');
    }
    return result.rows[0];
  }
}
