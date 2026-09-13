import {
  Body,
  Controller,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { CustomerAuthGuard } from '../auth/customer-auth.guard';
import type { AuthenticatedRequest } from '../auth/customer-auth.guard';
import { PlayerSessionGuard } from '../sessions/player-session.guard';
import type { PlayerAuthenticatedRequest } from '../sessions/player-session.guard';
import { PlayerSessionStore } from '../sessions/player-session-store.service';
import {
  ActivateDeviceDto,
  BootstrapDeviceDto,
  DeviceCredentialsDto,
  MobileSessionDto,
  MobileSessionLogoutDto,
  RefreshMobileSessionDto,
} from './devices.dto';
import { DevicesService } from './devices.service';

@Controller()
export class DevicesController {
  constructor(
    private readonly devices: DevicesService,
    private readonly playerSessions: PlayerSessionStore,
  ) {}

  @Post('devices/bootstrap')
  bootstrap(@Body() input: BootstrapDeviceDto) {
    return this.devices.bootstrap(input);
  }

  @Post('device-activations')
  @UseGuards(CustomerAuthGuard)
  activate(
    @Req() request: AuthenticatedRequest,
    @Body() input: ActivateDeviceDto,
  ) {
    return this.devices.activateForUser(request.authenticatedUser!.id, input);
  }

  @Post('device-sessions')
  issueSession(@Body() input: DeviceCredentialsDto) {
    return this.devices.issueSession(undefined, input);
  }

  @Post('device-sessions/heartbeat')
  @UseGuards(PlayerSessionGuard)
  heartbeat(@Req() request: PlayerAuthenticatedRequest) {
    return this.playerSessions
      .consumeRateLimit('heartbeat', request.playerSession!.accountId, 60, 60)
      .then((allowed) => {
        if (!allowed) {
          throw new HttpException(
            'Heartbeat rate limit exceeded',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        return {
          status: 'active' as const,
          expiresAt: request.playerSession!.expiresAt,
          expiresInSeconds: request.playerSession!.expiresInSeconds,
          nextHeartbeatInSeconds: 30,
        };
      });
  }

  @Post('mobile/session')
  @UseGuards(CustomerAuthGuard)
  openMobileSession(
    @Req() request: AuthenticatedRequest,
    @Body() input: MobileSessionDto,
  ) {
    return this.devices.openMobileSession(request.authenticatedUser!.id, input);
  }

  @Post('mobile/session/refresh')
  @UseGuards(CustomerAuthGuard)
  refreshMobileSession(
    @Req() request: AuthenticatedRequest,
    @Body() input: RefreshMobileSessionDto,
  ) {
    return this.devices.refreshMobileSession(
      request.authenticatedUser!.id,
      input,
    );
  }

  @Post('mobile/session/logout')
  @UseGuards(CustomerAuthGuard)
  closeMobileSession(
    @Req() request: AuthenticatedRequest,
    @Body() input: MobileSessionLogoutDto,
  ) {
    return this.devices.closeMobileSession(
      request.authenticatedUser!.id,
      input,
    );
  }

  @Post('me/subscriptions/:subscriptionId/devices/:deviceId/switch')
  @UseGuards(CustomerAuthGuard)
  switchSubscriptionDevice(
    @Req() request: AuthenticatedRequest,
    @Param('subscriptionId', ParseUUIDPipe) subscriptionId: string,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
  ) {
    return this.devices.switchSubscriptionDevice(
      request.authenticatedUser!.id,
      subscriptionId,
      deviceId,
    );
  }
}
