import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PoolClient } from 'pg';
import { createHash, randomUUID } from 'node:crypto';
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
  MobileSessionDto,
  MobileSessionLogoutDto,
  RefreshMobileSessionDto,
} from './devices.dto';

interface DeviceRow {
  id: string;
  virtual_mac: string;
}

interface SubscriptionRow {
  id: string;
  ends_at: Date;
  max_devices: number;
  device_switch_count?: number;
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

  async openMobileSession(userId: string, input: MobileSessionDto) {
    const started = Date.now();
    if (
      !(await this.playerSessions.consumeRateLimit(
        'mobile-session',
        userId,
        10,
        60,
      ))
    ) {
      throw new HttpException(
        'Too many login attempts',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const identity = deriveDeviceIdentity(input.installationId);
    const issued = await this.database.withTransaction(async (client) => {
      await this.ensureProfile(client, userId);
      const subscriptions = await client.query<SubscriptionRow>(
        `select s.id, s.ends_at, p.max_devices, s.device_switch_count,
                c.source_type
           from app_private.subscriptions s
           join app_private.plans p on p.id = s.plan_id
           join app_private.orders o on o.id = s.order_id
           join app_private.iptv_credentials c on c.id = s.credential_id
          where s.user_id = $1 and ($2::uuid is null or s.id = $2)
            and s.status = 'active' and s.starts_at <= now() and s.ends_at > now()
            and o.status = 'fulfilled' and c.status in ('assigned', 'active')
            and (c.provider_expires_at is null or c.provider_expires_at > now())
          order by s.ends_at asc for update of s, c limit 2`,
        [userId, input.subscriptionId ?? null],
      );
      if (subscriptions.rows.length === 0) {
        throw new ConflictException({
          code: 'SUBSCRIPTION_INACTIVE',
          message: 'No valid paid IPTV subscription is available',
        });
      }
      if (!input.subscriptionId && subscriptions.rows.length > 1) {
        throw new ConflictException({
          code: 'SUBSCRIPTION_SELECTION_REQUIRED',
          message: 'Subscription selection is required',
        });
      }
      const subscription = subscriptions.rows[0];
      const deviceResult = await client.query<
        DeviceRow & { user_id: string | null }
      >(
        `insert into app_private.devices
           (user_id, platform, name, identifier_hash, app_version, os_version, claimed_at, last_seen_at)
         values ($1, $2, $3, $4, $5, $6, now(), now())
         on conflict (identifier_hash) do update set
           platform = excluded.platform, name = excluded.name,
           app_version = excluded.app_version, os_version = excluded.os_version,
           last_seen_at = now(), updated_at = now()
         returning id, virtual_mac, user_id`,
        [
          userId,
          input.platform,
          input.name,
          identity.identifierHash,
          input.appVersion ?? null,
          input.osVersion ?? null,
        ],
      );
      const device = deviceResult.rows[0];
      const transferredAccounts: string[] = [];
      if (device.user_id && device.user_id !== userId) {
        const previousBindings = await client.query<ActiveBindingRow>(
          `select sd.id, sd.subscription_id, sd.device_id, s.user_id, sd.activated_at
             from app_private.subscription_devices sd
             join app_private.subscriptions s on s.id = sd.subscription_id
            where sd.device_id = $1 and sd.revoked_at is null
            for update of sd`,
          [device.id],
        );
        const previousBindingIds = previousBindings.rows.map((row) => row.id);
        transferredAccounts.push(
          ...previousBindings.rows.map((row) => row.user_id),
        );
        if (previousBindingIds.length > 0) {
          await client.query(
            `update app_private.device_sessions
                set revoked_at = now(), revoke_reason = 'account_switched'
              where subscription_device_id = any($1::uuid[])
                and revoked_at is null`,
            [previousBindingIds],
          );
          await client.query(
            `update app_private.subscription_devices
                set revoked_at = now(), revoke_reason = 'account_switched'
              where id = any($1::uuid[])`,
            [previousBindingIds],
          );
        }
      }
      if (device.user_id !== userId) {
        await client.query(
          `update app_private.devices
              set user_id = $1, claimed_at = now(), updated_at = now()
            where id = $2`,
          [userId, device.id],
        );
      }
      const bindings = await client.query<
        ActiveBindingRow & {
          name: string;
          platform: string;
          last_seen_at: Date | null;
        }
      >(
        `select sd.id, sd.subscription_id, sd.device_id, s.user_id, sd.activated_at,
                d.name, d.platform, d.last_seen_at
           from app_private.subscription_devices sd
           join app_private.subscriptions s on s.id = sd.subscription_id
           join app_private.devices d on d.id = sd.device_id
          where sd.revoked_at is null and (sd.subscription_id = $1 or sd.device_id = $2)
          order by sd.activated_at, sd.id for update of sd`,
        [subscription.id, device.id],
      );
      const current = bindings.rows.find(
        (row) =>
          row.subscription_id === subscription.id &&
          row.device_id === device.id,
      );
      const onOtherSubscription = bindings.rows.find(
        (row) =>
          row.device_id === device.id &&
          row.subscription_id !== subscription.id,
      );
      if (onOtherSubscription) {
        throw new ConflictException({
          code: 'DEVICE_BOUND_TO_ANOTHER_SUBSCRIPTION',
          message: 'This device is already using another subscription',
        });
      }
      const activeForSubscription = bindings.rows.filter(
        (row) => row.subscription_id === subscription.id,
      );
      if (
        !current &&
        activeForSubscription.length >= subscription.max_devices
      ) {
        throw new ConflictException({
          code: 'DEVICE_LIMIT_REACHED',
          message: 'This subscription has reached its device limit',
          maxDevices: subscription.max_devices,
          devices: activeForSubscription.map((row) => ({
            id: row.device_id,
            name: row.name,
            platform: row.platform,
            lastSeenAt: row.last_seen_at,
          })),
        });
      }
      const bindingId = current
        ? (
            await client.query<{ id: string }>(
              `update app_private.subscription_devices set last_verified_at = now() where id = $1 returning id`,
              [current.id],
            )
          ).rows[0].id
        : (
            await client.query<{ id: string }>(
              `insert into app_private.subscription_devices (subscription_id, device_id, activated_by_user_id) values ($1, $2, $3) returning id`,
              [subscription.id, device.id, userId],
            )
          ).rows[0].id;
      return {
        ...(await this.rotateMobileTokens(
        client,
        bindingId,
        userId,
        device.id,
        subscription,
        )),
        transferredAccounts,
      };
    });
    await Promise.all(
      [...new Set(issued.transferredAccounts)].map((accountId) =>
        this.playerSessions.revokeDevice(
          accountId,
          issued.deviceId,
          'account_switched',
        ),
      ),
    );
    await this.activateAndQueue(issued);
    await this.performance.record('login', Date.now() - started, 'success');
    return this.mobileSessionResponse(issued);
  }

  async closeMobileSession(userId: string, input: MobileSessionLogoutDto) {
    const identifierHash = deriveDeviceIdentity(
      input.installationId,
    ).identifierHash;
    const released = await this.database.withTransaction(async (client) => {
      const device = await client.query<{ id: string }>(
        `select id from app_private.devices
          where identifier_hash = $1 and user_id = $2
          for update`,
        [identifierHash, userId],
      );
      if (!device.rows[0]) return null;
      const bindings = await client.query<{ id: string }>(
        `select sd.id
           from app_private.subscription_devices sd
           join app_private.subscriptions s on s.id = sd.subscription_id
          where sd.device_id = $1 and s.user_id = $2 and sd.revoked_at is null
          for update of sd`,
        [device.rows[0].id, userId],
      );
      const bindingIds = bindings.rows.map((binding) => binding.id);
      if (bindingIds.length > 0) {
        await client.query(
          `update app_private.device_sessions
              set revoked_at = now(), revoke_reason = 'customer_logout'
            where subscription_device_id = any($1::uuid[])
              and revoked_at is null`,
          [bindingIds],
        );
        await client.query(
          `update app_private.subscription_devices
              set revoked_at = now(), revoke_reason = 'customer_logout'
            where id = any($1::uuid[])`,
          [bindingIds],
        );
      }
      await client.query(
        `update app_private.devices
            set user_id = null, claimed_at = null, updated_at = now()
          where id = $1`,
        [device.rows[0].id],
      );
      return device.rows[0].id;
    });
    if (released) {
      await this.playerSessions.revokeDevice(
        userId,
        released,
        'customer_logout',
      );
    }
    return { status: 'signed_out' as const };
  }

  async switchSubscriptionDevice(
    userId: string,
    subscriptionId: string,
    deviceId: string,
  ) {
    const result = await this.database.withTransaction(async (client) => {
      const subscription = await client.query<{
        device_switch_count: number;
      }>(
        `select device_switch_count
           from app_private.subscriptions
          where id = $1 and user_id = $2 and status = 'active'
            and starts_at <= now() and ends_at > now()
          for update`,
        [subscriptionId, userId],
      );
      if (!subscription.rows[0]) {
        throw new NotFoundException('Active subscription was not found');
      }
      if (subscription.rows[0].device_switch_count >= 5) {
        throw new ConflictException({
          code: 'DEVICE_SWITCH_LIMIT_REACHED',
          message: 'This subscription has used all five device switches',
          maxSwitches: 5,
        });
      }
      const binding = await client.query<{ id: string }>(
        `select sd.id
           from app_private.subscription_devices sd
           join app_private.subscriptions s on s.id = sd.subscription_id
          where sd.subscription_id = $1 and sd.device_id = $2
            and s.user_id = $3 and sd.revoked_at is null
          for update of sd`,
        [subscriptionId, deviceId, userId],
      );
      if (!binding.rows[0]) {
        throw new NotFoundException('Active device was not found');
      }
      await client.query(
        `update app_private.device_sessions
            set revoked_at = now(), revoke_reason = 'customer_device_switch'
          where subscription_device_id = $1 and revoked_at is null`,
        [binding.rows[0].id],
      );
      await client.query(
        `update app_private.subscription_devices
            set revoked_at = now(), revoke_reason = 'customer_device_switch'
          where id = $1`,
        [binding.rows[0].id],
      );
      await client.query(
        `update app_private.devices
            set user_id = null, claimed_at = null, updated_at = now()
          where id = $1`,
        [deviceId],
      );
      const updated = await client.query<{ device_switch_count: number }>(
        `update app_private.subscriptions
            set device_switch_count = device_switch_count + 1,
                last_device_switch_at = now(), updated_at = now()
          where id = $1
          returning device_switch_count`,
        [subscriptionId],
      );
      return updated.rows[0].device_switch_count;
    });
    await this.playerSessions.revokeDevice(
      userId,
      deviceId,
      'customer_device_switch',
    );
    return {
      status: 'device_released' as const,
      deviceId,
      switchCount: result,
      switchesRemaining: 5 - result,
    };
  }

  async refreshMobileSession(userId: string, input: RefreshMobileSessionDto) {
    const refreshHash = this.hashOpaqueToken(input.refreshToken);
    const identifierHash = deriveDeviceIdentity(
      input.installationId,
    ).identifierHash;
    const issued = await this.database.withTransaction(async (client) => {
      const result = await client.query<
        BindingRow & { session_id: string; refresh_token_family_id: string }
      >(
        `select sd.id, sd.subscription_id, sd.device_id, s.user_id, s.ends_at, c.source_type,
                ds.id as session_id, ds.refresh_token_family_id
           from app_private.device_sessions ds
           join app_private.subscription_devices sd on sd.id = ds.subscription_device_id
           join app_private.devices d on d.id = sd.device_id
           join app_private.subscriptions s on s.id = sd.subscription_id
           join app_private.orders o on o.id = s.order_id
           join app_private.iptv_credentials c on c.id = s.credential_id
          where ds.refresh_token_hash = $1 and d.identifier_hash = $2 and s.user_id = $3
            and ds.revoked_at is null and ds.refresh_expires_at > now()
            and sd.revoked_at is null and s.status = 'active' and s.ends_at > now()
            and o.status = 'fulfilled' and c.status in ('assigned', 'active')
          for update of ds, sd, s, c`,
        [refreshHash, identifierHash, userId],
      );
      const current = result.rows[0];
      if (!current)
        throw new UnauthorizedException(
          'Invalid or expired player refresh token',
        );
      await client.query(
        `update app_private.device_sessions set revoked_at = now(), revoke_reason = 'refresh_rotated', last_refreshed_at = now() where id = $1`,
        [current.session_id],
      );
      return this.rotateMobileTokens(
        client,
        current.id,
        userId,
        current.device_id,
        {
          id: current.subscription_id,
          ends_at: current.ends_at,
          max_devices: 1,
          source_type: current.source_type,
        },
        current.refresh_token_family_id,
      );
    });
    await this.activateAndQueue(issued);
    return this.mobileSessionResponse(issued);
  }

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
        `select s.id, s.ends_at, p.max_devices, s.device_switch_count,
                c.source_type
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
      if (
        overflowCount > 0 &&
        (subscription.device_switch_count ?? 0) >= 5
      ) {
        throw new ConflictException({
          code: 'DEVICE_SWITCH_LIMIT_REACHED',
          message: 'This subscription has used all five device switches',
          maxSwitches: 5,
        });
      }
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
      if (overflowCount > 0) {
        await client.query(
          `update app_private.subscriptions
              set device_switch_count = device_switch_count + 1,
                  last_device_switch_at = now(), updated_at = now()
            where id = $1`,
          [subscription.id],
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

  private async rotateMobileTokens(
    client: PoolClient,
    bindingId: string,
    accountId: string,
    deviceId: string,
    subscription: SubscriptionRow,
    familyId: string = randomUUID(),
  ) {
    await client.query(
      `update app_private.device_sessions
          set revoked_at = now(), revoke_reason = 'session_rotated'
        where subscription_device_id = $1 and revoked_at is null`,
      [bindingId],
    );
    const access = generateSessionToken();
    const refresh = generateSessionToken();
    const session = await client.query<{
      expires_at: Date;
      refresh_expires_at: Date;
    }>(
      `insert into app_private.device_sessions (
         subscription_device_id, token_hash, expires_at,
         refresh_token_hash, refresh_token_family_id, refresh_expires_at
       ) values (
         $1, $2, least($3::timestamptz, now() + interval '15 minutes'),
         $4, $5, least($3::timestamptz, now() + interval '90 days')
       ) returning expires_at, refresh_expires_at`,
      [bindingId, access.hash, subscription.ends_at, refresh.hash, familyId],
    );
    return {
      status: 'active' as const,
      accessToken: access.raw,
      refreshToken: refresh.raw,
      expiresAt: session.rows[0].expires_at,
      refreshExpiresAt: session.rows[0].refresh_expires_at,
      accountId,
      deviceId,
      subscriptionId: subscription.id,
      sourceType: subscription.source_type,
    };
  }

  private async activateAndQueue(issued: {
    accessToken: string;
    accountId: string;
    deviceId: string;
    subscriptionId: string;
    expiresAt: Date;
  }) {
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
  }

  private mobileSessionResponse(issued: {
    status: 'active';
    accessToken: string;
    refreshToken: string;
    expiresAt: Date;
    refreshExpiresAt: Date;
    deviceId: string;
    subscriptionId: string;
    sourceType: 'xtream' | 'm3u' | 'direct_url';
  }) {
    return {
      status: issued.status,
      accessToken: issued.accessToken,
      refreshToken: issued.refreshToken,
      expiresAt: issued.expiresAt,
      refreshExpiresAt: issued.refreshExpiresAt,
      deviceId: issued.deviceId,
      subscriptionId: issued.subscriptionId,
      sourceType: issued.sourceType,
    };
  }

  private hashOpaqueToken(rawToken: string): Buffer {
    return createHash('sha256').update(rawToken, 'utf8').digest();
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
