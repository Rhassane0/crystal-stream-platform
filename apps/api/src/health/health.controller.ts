import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DatabaseService } from '../database/database.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get('live')
  @ApiOperation({ summary: 'Process liveness check' })
  live() {
    return { status: 'ok' } as const;
  }

  @Get('ready')
  @ApiOperation({ summary: 'Database readiness check' })
  async ready() {
    try {
      await this.database.query('select 1');
      return { status: 'ready', database: 'available' } as const;
    } catch {
      throw new ServiceUnavailableException('Database is unavailable');
    }
  }
}
