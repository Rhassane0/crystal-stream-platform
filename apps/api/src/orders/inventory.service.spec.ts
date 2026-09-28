import { InventoryService } from './inventory.service';
import { DatabaseService } from '../database/database.service';

/** Collapses whitespace so assertions read against the SQL's shape, not its
 * indentation. */
const flat = (sql: string) => sql.replace(/\s+/g, ' ').trim();

describe('InventoryService.releaseExpiredReservations', () => {
  function build(rowCount = 0) {
    const query = jest.fn().mockResolvedValue({ rows: [], rowCount });
    const database = { query } as unknown as DatabaseService;
    return { service: new InventoryService(database), query };
  }

  it('only reclaims reservations whose grace period has fully elapsed', async () => {
    const { service, query } = build();
    await service.releaseExpiredReservations();

    const [sql, params] = query.mock.calls[0];
    expect(flat(sql)).toContain(
      'c.reserved_until <= now() - make_interval(mins => $1)',
    );
    // Fulfillment accepts a late payment without checking reserved_until, so
    // reclaiming at expiry would race a slow webhook.
    expect(params[0]).toBeGreaterThanOrEqual(60);
  });

  it('never reclaims from an order that is paid, fulfilling or fulfilled', async () => {
    const { service, query } = build();
    await service.releaseExpiredReservations();

    const statuses = query.mock.calls[0][1][1] as string[];
    expect(statuses).toEqual(
      expect.arrayContaining(['pending', 'awaiting_payment', 'cancelled']),
    );
    for (const live of ['paid', 'fulfilling', 'fulfilled']) {
      expect(statuses).not.toContain(live);
    }
  });

  it('never reclaims when a payment for the order succeeded', async () => {
    const { service, query } = build();
    await service.releaseExpiredReservations();

    const sql = flat(query.mock.calls[0][0]);
    expect(sql).toContain('not exists');
    expect(sql).toContain("p.status = 'paid'");
  });

  it('clears the reservation columns so the check constraint still holds', async () => {
    const { service, query } = build();
    await service.releaseExpiredReservations();

    const sql = flat(query.mock.calls[0][0]);
    expect(sql).toContain("set status = 'available'");
    expect(sql).toContain('reserved_order_id = null');
    expect(sql).toContain('reserved_until = null');
  });

  it('claims rows with skip locked so concurrent sweeps divide the work', async () => {
    const { service, query } = build();
    await service.releaseExpiredReservations();

    expect(flat(query.mock.calls[0][0])).toContain(
      'for update of c skip locked',
    );
  });

  it('reports how many credentials returned to the pool', async () => {
    const { service } = build(4);
    await expect(service.releaseExpiredReservations()).resolves.toBe(4);
  });

  it('bounds each sweep so one checkout cannot rewrite the whole table', async () => {
    const { service, query } = build();
    await service.releaseExpiredReservations(25);

    expect(flat(query.mock.calls[0][0])).toContain('limit $3');
    expect(query.mock.calls[0][1][2]).toBe(25);
  });
});

describe('InventoryService.reserveForCheckout', () => {
  it('does not fail a checkout when the reclaim sweep errors', async () => {
    const query = jest.fn().mockRejectedValue(new Error('sweep exploded'));
    const withTransaction = jest.fn().mockResolvedValue('credential-id');
    const database = { query, withTransaction } as unknown as DatabaseService;

    await expect(
      new InventoryService(database).reserveForCheckout('order-1'),
    ).resolves.toBe('credential-id');
    expect(withTransaction).toHaveBeenCalled();
  });

  it('rejects reservation windows outside the allowed range before touching the database', async () => {
    const query = jest.fn();
    const withTransaction = jest.fn();
    const database = { query, withTransaction } as unknown as DatabaseService;
    const service = new InventoryService(database);

    await expect(service.reserveForCheckout('order-1', 1)).rejects.toThrow();
    await expect(service.reserveForCheckout('order-1', 120)).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
    expect(withTransaction).not.toHaveBeenCalled();
  });

  it('limits a checkout to its named provider pool', async () => {
    const client = {
      query: jest
        .fn()
        .mockResolvedValueOnce({ rows: [{ id: 'order-1', status: 'pending' }] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ id: 'credential-1' }] })
        .mockResolvedValue({ rows: [] }),
    };
    const database = {
      query: jest.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
      withTransaction: jest.fn((work) => work(client)),
    } as unknown as DatabaseService;

    await new InventoryService(database).reserveForCheckout(
      'order-1',
      30,
      15,
      'staging_test_provider',
    );

    const allocationSql = flat(client.query.mock.calls[2][0]);
    expect(allocationSql).toContain('select c.id');
    expect(allocationSql).toContain('p.code = $2');
    expect(client.query.mock.calls[2][1]).toEqual([
      15,
      'staging_test_provider',
    ]);
  });
});
