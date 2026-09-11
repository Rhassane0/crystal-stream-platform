import { ProviderCircuitBreakerService } from './provider-circuit-breaker.service';

describe('ProviderCircuitBreakerService', () => {
  it('opens after three failures and avoids another provider call', async () => {
    const breaker = new ProviderCircuitBreakerService();
    const provider = jest.fn().mockRejectedValue(new Error('offline'));
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await expect(breaker.execute('xtream', provider)).rejects.toThrow(
        'offline',
      );
    }
    await expect(breaker.execute('xtream', provider)).rejects.toThrow(
      'circuit is open',
    );
    expect(provider).toHaveBeenCalledTimes(3);
    expect(breaker.health('xtream')).toEqual({ failures: 3, open: true });
  });
});
