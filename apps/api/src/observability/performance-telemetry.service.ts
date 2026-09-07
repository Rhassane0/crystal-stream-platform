import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export type PerformanceMetric =
  'login' | 'home_load' | 'category_load' | 'catalog_sync' | 'playback_start';
export type PerformanceOutcome = 'success' | 'failure' | 'preparing' | 'stale';

@Injectable()
export class PerformanceTelemetryService {
  constructor(private readonly database: DatabaseService) {}

  async record(
    metric: PerformanceMetric,
    durationMs: number,
    outcome: PerformanceOutcome,
    dimensions: { provider?: string; platform?: string } = {},
  ): Promise<void> {
    try {
      await this.database.query(
        `insert into app_private.performance_samples
           (metric, duration_ms, outcome, provider, platform)
         values ($1, $2, $3, $4, $5)`,
        [
          metric,
          Math.max(0, Math.min(Math.round(durationMs), 3_600_000)),
          outcome,
          dimensions.provider?.slice(0, 30),
          dimensions.platform?.slice(0, 30),
        ],
      );
    } catch {
      // Telemetry is best effort and must never delay or fail playback/catalog access.
    }
  }

  async summaries(hours = 24) {
    try {
      const result = await this.database.query<{
        metric: PerformanceMetric;
        samples: string;
        p50_ms: number;
        p95_ms: number;
        p99_ms: number;
      }>(
        `select metric, count(*)::text as samples,
              percentile_cont(0.50) within group (order by duration_ms)::integer as p50_ms,
              percentile_cont(0.95) within group (order by duration_ms)::integer as p95_ms,
              percentile_cont(0.99) within group (order by duration_ms)::integer as p99_ms
         from app_private.performance_samples
        where created_at >= now() - make_interval(hours => $1)
        group by metric order by metric`,
        [Math.min(Math.max(hours, 1), 24 * 30)],
      );
      return result.rows.map((row) => ({
        ...row,
        samples: Number(row.samples),
      }));
    } catch {
      return [];
    }
  }
}
