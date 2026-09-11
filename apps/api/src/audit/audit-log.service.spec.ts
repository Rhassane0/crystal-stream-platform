import { AuditLogService } from './audit-log.service';

describe('AuditLogService', () => {
  it('persists sanitized metadata and bounds user-agent length', async () => {
    const database = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const service = new AuditLogService(database as never);

    await service.record({
      actorKind: 'system',
      action: 'catalog.refresh.completed',
      resourceType: 'subscription',
      resourceId: 'subscription-1',
      userAgent: 'a'.repeat(600),
      metadata: {
        provider: 'm3u',
        itemCount: 10,
        password: 'must-not-persist',
        nested: { accessToken: 'also-secret', status: 'ok' },
        providerUrl:
          'https://provider.example/get.php?username=user&password=secret',
        apiValue: 'sk_test_should_not_persist',
      },
    });

    const values = database.query.mock.calls[0][1] as unknown[];
    expect(values[6]).toHaveLength(512);
    expect(JSON.parse(String(values[7]))).toEqual({
      provider: 'm3u',
      itemCount: 10,
      nested: { status: 'ok' },
      providerUrl: '[REDACTED]',
      apiValue: '[REDACTED]',
    });
  });

  it('rejects oversized metadata', async () => {
    const database = { query: jest.fn() };
    const service = new AuditLogService(database as never);
    await expect(
      service.record({
        actorKind: 'system',
        action: 'test',
        resourceType: 'test',
        metadata: { data: 'x'.repeat(70_000) },
      }),
    ).rejects.toThrow('Audit metadata is too large');
    expect(database.query).not.toHaveBeenCalled();
  });
});
