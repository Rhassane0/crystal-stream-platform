import { Injectable, ServiceUnavailableException } from '@nestjs/common';

interface CircuitState {
  failures: number;
  openUntil: number;
}

@Injectable()
export class ProviderCircuitBreakerService {
  private readonly states = new Map<string, CircuitState>();
  private readonly failureThreshold = 3;
  private readonly resetAfterMs = 30_000;

  async execute<T>(provider: string, operation: () => Promise<T>): Promise<T> {
    const state = this.states.get(provider) ?? { failures: 0, openUntil: 0 };
    if (state.openUntil > Date.now()) {
      throw new ServiceUnavailableException('IPTV provider circuit is open');
    }
    try {
      const result = await operation();
      this.states.set(provider, { failures: 0, openUntil: 0 });
      return result;
    } catch (error) {
      const failures = state.failures + 1;
      this.states.set(provider, {
        failures,
        openUntil:
          failures >= this.failureThreshold
            ? Date.now() + this.resetAfterMs
            : 0,
      });
      throw error;
    }
  }

  health(provider: string): { failures: number; open: boolean } {
    const state = this.states.get(provider) ?? { failures: 0, openUntil: 0 };
    return { failures: state.failures, open: state.openUntil > Date.now() };
  }
}
