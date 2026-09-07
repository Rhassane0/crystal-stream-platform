import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { CatalogQueueService } from './catalog-queue.service';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class CatalogWorkerService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private readonly logger = new Logger(CatalogWorkerService.name);
  private stopped = false;
  private consecutiveFailures = 0;

  constructor(
    private readonly queue: CatalogQueueService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    if (
      this.config.get<string>('BACKGROUND_WORKERS_ENABLED') !== 'false' &&
      this.config.get<string>('WORKER_ROLE') !== 'api' &&
      this.queue.isConfigured()
    ) {
      this.stopped = false;
      this.schedule(0);
    }
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.runScheduled(), delayMs);
  }

  private async runScheduled(): Promise<void> {
    let nextDelay = 1_000;
    try {
      await this.queue.processOnce();
      this.consecutiveFailures = 0;
    } catch (error) {
      this.consecutiveFailures += 1;
      nextDelay = Math.min(
        30_000,
        1_000 * 2 ** Math.min(this.consecutiveFailures - 1, 5),
      );
      if (
        this.consecutiveFailures === 1 ||
        this.consecutiveFailures % 5 === 0
      ) {
        this.logger.warn(
          `Catalog worker unavailable; retrying in ${nextDelay}ms (${this.errorKind(error)})`,
        );
      }
    } finally {
      this.schedule(nextDelay);
    }
  }

  private errorKind(error: unknown): string {
    if (!error || typeof error !== 'object') return 'unknown_error';
    const code = 'code' in error ? String(error.code) : undefined;
    return code?.replace(/[^A-Z0-9_-]/gi, '').slice(0, 40) || 'worker_error';
  }
}
