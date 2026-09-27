import { Type } from 'class-transformer';
import {
  IsIn,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export class DebugIptvPreviewDto {
  @IsIn(['xtream', 'm3u'])
  type!: 'xtream' | 'm3u';

  @ValidateIf((input: DebugIptvPreviewDto) => input.type === 'xtream')
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  host?: string;

  @ValidateIf((input: DebugIptvPreviewDto) => input.type === 'xtream')
  @IsString()
  @Length(1, 256)
  username?: string;

  @ValidateIf((input: DebugIptvPreviewDto) => input.type === 'xtream')
  @IsString()
  @Length(1, 512)
  password?: string;

  @ValidateIf((input: DebugIptvPreviewDto) => input.type === 'm3u')
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  url?: string;
}

export class IptvCatalogQueryDto {
  @IsOptional()
  @IsIn(['live', 'vod', 'series'])
  kind?: 'live' | 'vod' | 'series';

  @IsOptional()
  @IsString()
  @MaxLength(128)
  categoryId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  offset = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(300)
  limit = 300;
}

export class PerformanceSampleDto {
  @IsIn([
    'login',
    'home_load',
    'category_load',
    'catalog_sync',
    'playback_start',
  ])
  metric!:
    'login' | 'home_load' | 'category_load' | 'catalog_sync' | 'playback_start';

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3_600_000)
  durationMs!: number;

  @IsIn(['success', 'failure', 'preparing', 'stale'])
  outcome!: 'success' | 'failure' | 'preparing' | 'stale';

  @IsOptional()
  @IsIn(['android', 'android_tv', 'ios', 'tizen_tv'])
  platform?: 'android' | 'android_tv' | 'ios' | 'tizen_tv';
}

export class ViewingProgressDto {
  @IsUUID()
  eventId!: string;

  @IsIn(['live', 'vod', 'series'])
  kind!: 'live' | 'vod' | 'series';

  @IsString()
  @Length(1, 256)
  itemId!: string;

  @IsOptional()
  @IsBoolean()
  started = false;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(120)
  watchSeconds!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  positionMs!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  durationMs?: number;

  @IsOptional()
  @IsBoolean()
  completed = false;

  @IsIn(['android', 'android_tv', 'ios', 'tizen_tv'])
  platform!: 'android' | 'android_tv' | 'ios' | 'tizen_tv';
}
