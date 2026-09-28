import { ServiceUnavailableException } from '@nestjs/common';
import { PanelProvisioningService } from './panel-provisioning.service';

describe('PanelProvisioningService', () => {
  const orderId = '10000000-0000-4000-8000-000000000001';

  it('leaves non-panel paid orders on the existing inventory path', async () => {
    const database = {
      query: jest.fn().mockResolvedValue({
        rows: [{ plan_snapshot: { code: 'staging_xtream_1_day' } }],
      }),
    };
    const panel = { createM3u: jest.fn() };
    const service = new PanelProvisioningService(
      database as never,
      panel as never,
      {} as never,
    );
    await expect(service.provisionPaidOrder(orderId)).resolves.toBeUndefined();
    expect(panel.createM3u).not.toHaveBeenCalled();
  });

  it('never calls create again for an already requested order', async () => {
    const client = {
      query: jest
        .fn()
        .mockResolvedValueOnce({ rows: [{ status: 'paid' }] })
        .mockResolvedValueOnce({ rows: [{ status: 'requested' }] }),
    };
    const database = {
      query: jest.fn().mockResolvedValue({
        rows: [
          {
            plan_snapshot: { panel: 'neo4k', months: 1, bouquetId: '46576' },
          },
        ],
      }),
      withTransaction: jest.fn(
        (operation: (value: typeof client) => Promise<unknown>) =>
          operation(client),
      ),
    };
    const panel = { createM3u: jest.fn() };
    const service = new PanelProvisioningService(
      database as never,
      panel as never,
      {} as never,
    );
    await expect(service.provisionPaidOrder(orderId)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(panel.createM3u).not.toHaveBeenCalled();
  });
});
