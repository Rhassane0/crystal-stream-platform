import { CatalogStoreService } from './catalog-store.service';

describe('CatalogStoreService discovery rankings', () => {
  const subscriptionId = '10000000-0000-4000-8000-000000000001';
  const accountId = '20000000-0000-4000-8000-000000000002';

  it.each(['trending', 'latest', 'recommended', 'popular_live'] as const)(
    'gives every bound parameter an explicit PostgreSQL type for %s',
    async (rail) => {
      const database = {
        query: jest.fn().mockResolvedValue({ rows: [] }),
      };
      const service = new CatalogStoreService(database as never, {} as never);

      await service.getRankedItems(subscriptionId, rail, accountId, 30);

      const [query, values] = database.query.mock.calls[0] as [
        string,
        unknown[],
      ];
      expect(query).toContain('i.subscription_id = $1::uuid');
      expect(query).toContain('$2::uuid is not null');
      expect(query).toContain('limit $3::integer');
      expect(values).toEqual([subscriptionId, accountId, 30]);
    },
  );
});
