import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogQueueService } from './catalog-queue.service';

@Injectable()
export class CatalogWorkerService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(private readonly queue: CatalogQueueService) {}

  onModuleInit(): void {
    if (this.queue.isConfigured()) {
      this.timer = setInterval(() => void this.queue.processOnce(), 1_000);
    }
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
