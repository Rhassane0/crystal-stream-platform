import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from 'class-validator';

export class BootstrapDeviceDto {
  @IsString()
  @Length(8, 256)
  installationId!: string;

  @IsIn(['ios', 'tvos', 'android', 'android_tv', 'fire_tv', 'tizen_tv'])
  platform!: 'ios' | 'tvos' | 'android' | 'android_tv' | 'fire_tv' | 'tizen_tv';

  @IsString()
  @Length(1, 120)
  name!: string;

  @IsOptional()
  @IsString()
  @Length(1, 40)
  appVersion?: string;

  @IsOptional()
  @IsString()
  @Length(1, 80)
  osVersion?: string;
}

export class DeviceCredentialsDto {
  @IsString()
  @Matches(/^(?:[A-Fa-f0-9]{2}[:-]){5}[A-Fa-f0-9]{2}$/)
  virtualMac!: string;

  @IsString()
  @Matches(/^CS-(?:[A-Fa-f0-9]{4}-){3}[A-Fa-f0-9]{4}$/)
  deviceKey!: string;
}

export class ActivateDeviceDto extends DeviceCredentialsDto {
  @IsOptional()
  @IsUUID()
  subscriptionId?: string;
}

export class MobileSessionDto extends BootstrapDeviceDto {
  @IsOptional()
  @IsUUID()
  subscriptionId?: string;
}

export class RefreshMobileSessionDto {
  @IsString()
  @Length(32, 256)
  refreshToken!: string;

  @IsString()
  @Length(8, 256)
  installationId!: string;
}

export class MobileSessionLogoutDto {
  @IsString()
  @Length(8, 256)
  installationId!: string;
}
