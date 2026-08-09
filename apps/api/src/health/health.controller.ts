import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DatabaseService } from '../database/database.service';
import { PlayerSessionStore } from '../sessions/player-session-store.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly database: DatabaseService,
    private readonly playerSessions: PlayerSessionStore,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'Process liveness check' })
  live() {
    return { status: 'ok' } as const;
  }

  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4')
  metrics() {
    return this.playerSessions.getPrometheusMetrics();
  }

  @Get('ready')
  @ApiOperation({ summary: 'Database readiness check' })
  async ready() {
    try {
      await this.database.query('select 1');
      const sessionStore = await this.playerSessions.getStatus();
      return { status: 'ready', database: 'available', sessionStore } as const;
    } catch {
      throw new ServiceUnavailableException('Database is unavailable');
    }
  }
}
