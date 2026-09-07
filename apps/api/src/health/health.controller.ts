import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DatabaseService } from '../database/database.service';
import { PlayerSessionStore } from '../sessions/player-session-store.service';
import { PerformanceTelemetryService } from '../observability/performance-telemetry.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly database: DatabaseService,
    private readonly playerSessions: PlayerSessionStore,
    private readonly performance: PerformanceTelemetryService,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'Process liveness check' })
  live() {
    return { status: 'ok' } as const;
  }

  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4')
  async metrics() {
    const [sessions, summaries] = await Promise.all([
      this.playerSessions.getPrometheusMetrics(),
      this.performance.summaries(),
    ]);
    const latency = summaries.flatMap((summary) => [
      `crystal_performance_duration_ms{metric="${summary.metric}",quantile="0.50"} ${summary.p50_ms}`,
      `crystal_performance_duration_ms{metric="${summary.metric}",quantile="0.95"} ${summary.p95_ms}`,
      `crystal_performance_duration_ms{metric="${summary.metric}",quantile="0.99"} ${summary.p99_ms}`,
      `crystal_performance_samples{metric="${summary.metric}"} ${summary.samples}`,
    ]);
    return `${sessions.trim()}\n${latency.join('\n')}\n`;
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
