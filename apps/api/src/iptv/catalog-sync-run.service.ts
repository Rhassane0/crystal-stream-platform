import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CatalogSnapshot } from './domain/catalog';

export interface CatalogSyncJobRecord {
  id: string;
  subscriptionId: string;
  attempts: number;
  availableAt: Date;
}

@Injectable()
export class CatalogSyncRunService {
  constructor(private readonly database: DatabaseService) {}

  async queued(job: CatalogSyncJobRecord): Promise<void> {
    await this.safeQuery(
      `insert into app_private.catalog_sync_runs (job_id, subscription_id, status, attempts, available_at) values ($1, $2, 'queued', $3, $4) on conflict (job_id) do update set status = 'queued', attempts = excluded.attempts, available_at = excluded.available_at, last_error = null`,
      [job.id, job.subscriptionId, job.attempts, job.availableAt],
    );
  }

  async started(job: CatalogSyncJobRecord): Promise<void> {
    await this.safeQuery(
      `update app_private.catalog_sync_runs set status = 'running', attempts = $2, started_at = now(), last_error = null where job_id = $1`,
      [job.id, job.attempts],
    );
  }

  async succeeded(
    job: CatalogSyncJobRecord,
    snapshot: CatalogSnapshot,
  ): Promise<void> {
    await this.safeQuery(
      `update app_private.catalog_sync_runs set status = 'succeeded', provider = $2, item_count = $3, finished_at = now(), last_error = null where job_id = $1`,
      [job.id, snapshot.provider, snapshot.items.length],
    );
  }

  async failed(job: CatalogSyncJobRecord, error: unknown): Promise<void> {
    await this.safeQuery(
      `update app_private.catalog_sync_runs set status = 'failed', attempts = $2, finished_at = now(), last_error = $3 where job_id = $1`,
      [
        job.id,
        job.attempts,
        error instanceof Error
          ? error.message.slice(0, 500)
          : 'Catalog sync failed',
      ],
    );
  }

  async recent(limit = 20) {
    const result = await this.database.query(
      `select job_id, subscription_id, status, attempts, provider, item_count, available_at, started_at, finished_at, last_error from app_private.catalog_sync_runs order by created_at desc limit $1`,
      [Math.min(Math.max(limit, 1), 100)],
    );
    return result.rows;
  }

  private async safeQuery(
    text: string,
    values: readonly unknown[],
  ): Promise<void> {
    try {
      await this.database.query(text, values);
    } catch {
      /* status persistence is best effort */
    }
  }
}
