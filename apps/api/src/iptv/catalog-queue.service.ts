import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { PlayerSession } from '../sessions/player-session-store.service';
import { CatalogSyncService } from './catalog-sync.service';
import { CatalogSyncRunService } from './catalog-sync-run.service';

interface CatalogSyncJob {
  id: string;
  session: Omit<PlayerSession, 'expiresAt'> & { expiresAt: string };
  attempts: number;
}

@Injectable()
export class CatalogQueueService implements OnModuleDestroy {
  private readonly redis?: Redis;
  private readonly workersEnabled: boolean;
  private readonly localJobs = new Map<string, CatalogSyncJob>();
  private readonly queueKey = 'catalog:sync:queue:v1';
  private readonly pendingPrefix = 'catalog:sync:pending:v1:';

  constructor(
    config: ConfigService,
    private readonly sync: CatalogSyncService,
    private readonly runs: CatalogSyncRunService,
  ) {
    this.workersEnabled =
      config.get<string>('BACKGROUND_WORKERS_ENABLED') !== 'false';
    const redisUrl = config.get<string>('REDIS_URL');
    if (redisUrl) {
      this.redis = new Redis(redisUrl, {
        enableOfflineQueue: false,
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        retryStrategy: () => null,
      });
      this.redis.on('error', () => undefined);
    }
  }

  isConfigured(): boolean {
    return Boolean(this.redis) && this.workersEnabled;
  }

  async enqueue(
    session: PlayerSession,
    delaySeconds = 0,
  ): Promise<string | null> {
    if (!this.redis || !this.workersEnabled) return null;
    const window = Math.floor(Date.now() / 300_000);
    const id = `${session.subscriptionId}:${window}`;
    const job: CatalogSyncJob = {
      id,
      session: { ...session, expiresAt: session.expiresAt.toISOString() },
      attempts: 0,
    };
    try {
      if (this.redis.status === 'wait') await this.redis.connect();
      const pending = await this.redis.set(
        `${this.pendingPrefix}${id}`,
        '1',
        'EX',
        900,
        'NX',
      );
      if (pending !== 'OK') return id;
      await this.redis.zadd(
        this.queueKey,
        Date.now() + delaySeconds * 1000,
        JSON.stringify(job),
      );
      await this.runs.queued({
        id,
        subscriptionId: session.subscriptionId,
        attempts: job.attempts,
        availableAt: new Date(Date.now() + delaySeconds * 1000),
      });
      return id;
    } catch {
      return null;
    }
  }

  async processOnce(): Promise<boolean> {
    const job = this.redis ? await this.claimRedisJob() : this.claimLocalJob();
    if (!job) return false;
    const record = {
      id: job.id,
      subscriptionId: job.session.subscriptionId,
      attempts: job.attempts,
      availableAt: new Date(),
    };
    await this.runs.started(record);
    try {
      const snapshot = await this.sync.refresh({
        ...job.session,
        expiresAt: new Date(job.session.expiresAt),
      });
      if (snapshot) await this.runs.succeeded(record, snapshot);
      await this.complete(job);
      await this.enqueue(
        { ...job.session, expiresAt: new Date(job.session.expiresAt) },
        300,
      );
    } catch (error) {
      await this.runs.failed(record, error);
      await this.retry(job);
    }
    return true;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis?.status === 'ready') await this.redis.quit();
    else this.redis?.disconnect();
  }

  private async claimRedisJob(): Promise<CatalogSyncJob | null> {
    try {
      if (this.redis!.status === 'wait') await this.redis!.connect();
      const values = (await this.redis!.eval(
        "local jobs=redis.call('ZRANGEBYSCORE',KEYS[1],'-inf',ARGV[1],'LIMIT',0,1); if #jobs==0 then return nil end; redis.call('ZREM',KEYS[1],jobs[1]); return jobs[1]",
        1,
        this.queueKey,
        Date.now().toString(),
      )) as string | null;
      return values ? (JSON.parse(values) as CatalogSyncJob) : null;
    } catch {
      return null;
    }
  }

  private claimLocalJob(): CatalogSyncJob | null {
    const job = this.localJobs.values().next().value as
      CatalogSyncJob | undefined;
    if (job) this.localJobs.delete(job.id);
    return job ?? null;
  }

  private async complete(job: CatalogSyncJob): Promise<void> {
    if (this.redis) await this.redis.del(`${this.pendingPrefix}${job.id}`);
  }

  private async retry(job: CatalogSyncJob): Promise<void> {
    if (job.attempts >= 5) {
      if (this.redis) await this.redis.del(`${this.pendingPrefix}${job.id}`);
      return;
    }
    const retryJob = { ...job, attempts: job.attempts + 1 };
    const delaySeconds = Math.min(300, 2 ** retryJob.attempts * 5);
    if (this.redis) {
      await this.redis.zadd(
        this.queueKey,
        Date.now() + delaySeconds * 1000,
        JSON.stringify(retryJob),
      );
    } else {
      this.localJobs.set(retryJob.id, retryJob);
    }
  }
}
