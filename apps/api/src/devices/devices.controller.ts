import {
  Body,
  Controller,
  ForbiddenException,
  Headers,
  Post,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import {
  ActivateDeviceDto,
  BootstrapDeviceDto,
  DeviceCredentialsDto,
} from './devices.dto';
import { DevicesService } from './devices.service';

@Controller()
export class DevicesController {
  constructor(
    private readonly devices: DevicesService,
    private readonly config: ConfigService,
  ) {}

  @Post('devices/bootstrap')
  bootstrap(@Body() input: BootstrapDeviceDto) {
    return this.devices.bootstrap(input);
  }

  @Post('device-activations')
  activate(
    @Headers('x-demo-user-id') demoUserId: string | undefined,
    @Body() input: ActivateDeviceDto,
  ) {
    return this.devices.activateForUser(
      this.requireDemoUser(demoUserId),
      input,
    );
  }

  @Post('device-sessions')
  issueSession(@Body() input: DeviceCredentialsDto) {
    return this.devices.issueSession(input);
  }

  private requireDemoUser(value: string | undefined): string {
    const isProduction = this.config.get<string>('NODE_ENV') === 'production';
    const demoAuthEnabled =
      this.config.get<string>('ALLOW_DEMO_AUTH') === 'true';
    if (isProduction || !demoAuthEnabled || !value || !isUUID(value)) {
      throw new ForbiddenException('Demo authentication is disabled');
    }
    return value;
  }
}
