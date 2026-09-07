import { ConfigService } from '@nestjs/config';
import { ProviderBulkheadService } from './provider-bulkhead.service';

describe('ProviderBulkheadService', () => {
  it('limits concurrent work independently for each provider host', async () => {
    const bulkhead = new ProviderBulkheadService(
      new ConfigService({
        IPTV_PROVIDER_MAX_CONCURRENT: 1,
        IPTV_PROVIDER_MAX_WAITING: 2,
      }),
    );
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const order: string[] = [];
    const first = bulkhead.run('https://one.example', async () => {
      order.push('first-start');
      await blocked;
      order.push('first-end');
      return 1;
    });
    await Promise.resolve();
    const second = bulkhead.run('https://one.example/path', async () => {
      order.push('second');
      return 2;
    });
    const other = bulkhead.run('https://two.example', async () => {
      order.push('other');
      return 3;
    });
    await expect(other).resolves.toBe(3);
    expect(order).toEqual(['first-start', 'other']);
    release();
    await expect(Promise.all([first, second])).resolves.toEqual([1, 2]);
    expect(order).toEqual(['first-start', 'other', 'first-end', 'second']);
  });

  it('rejects excess queued work instead of growing without bound', async () => {
    const bulkhead = new ProviderBulkheadService(
      new ConfigService({
        IPTV_PROVIDER_MAX_CONCURRENT: 1,
        IPTV_PROVIDER_MAX_WAITING: 0,
      }),
    );
    let release!: () => void;
    const active = bulkhead.run(
      'https://busy.example',
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    await Promise.resolve();
    await expect(
      bulkhead.run('https://busy.example', async () => undefined),
    ).rejects.toThrow('IPTV provider is busy');
    release();
    await active;
  });
});
