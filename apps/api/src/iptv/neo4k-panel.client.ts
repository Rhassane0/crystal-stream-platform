import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** The panel API returns one object for reseller and arrays for bouquets. */
@Injectable()
export class Neo4kPanelClient {
  constructor(private readonly config: ConfigService) {}

  async reseller(): Promise<{
    username: string;
    credits: number;
    enabled: boolean | null;
  }> {
    const row = this.first(await this.request('reseller'));
    if (row.status !== 'true' || typeof row.username !== 'string') {
      throw new ServiceUnavailableException('Panel reseller lookup failed');
    }
    const credits = Number(row.credits);
    if (!Number.isFinite(credits) || credits < 0) {
      throw new ServiceUnavailableException(
        'Panel returned invalid reseller credits',
      );
    }
    return {
      username: row.username,
      credits,
      enabled:
        row.enabled === '1' || row.enabled === 1
          ? true
          : row.enabled === '0' || row.enabled === 0
            ? false
            : null,
    };
  }

  async bouquets(): Promise<Array<{ id: string; name: string }>> {
    const rows = await this.request('bouquet');
    return rows.map((row) => {
      if (!/^[0-9]+$/.test(String(row.id)) || typeof row.name !== 'string') {
        throw new ServiceUnavailableException(
          'Panel returned an invalid bouquet',
        );
      }
      return { id: String(row.id), name: row.name };
    });
  }

  async createM3u(input: {
    months: 1 | 3 | 6 | 12;
    bouquetId: string;
    reference: string;
    country?: string;
  }): Promise<{ userId: string; url: string }> {
    if (
      ![1, 3, 6, 12].includes(input.months) ||
      !/^\d+$/.test(input.bouquetId)
    ) {
      throw new ServiceUnavailableException(
        'Unsupported panel subscription configuration',
      );
    }
    const params = new URLSearchParams({
      type: 'm3u',
      sub: String(input.months),
      pack: input.bouquetId,
      notes: input.reference,
    });
    if (input.country) params.set('country', input.country);
    const row = this.first(await this.request('new', params));
    if (
      row.status !== 'true' ||
      !/^[0-9]+$/.test(String(row.user_id)) ||
      typeof row.url !== 'string'
    ) {
      throw new ServiceUnavailableException('Panel did not create an M3U line');
    }
    const playlist = new URL(row.url);
    if (
      !['http:', 'https:'].includes(playlist.protocol) ||
      !playlist.hostname
    ) {
      throw new ServiceUnavailableException(
        'Panel returned an invalid M3U URL',
      );
    }
    return { userId: String(row.user_id), url: row.url };
  }

  private first(rows: Array<Record<string, unknown>>): Record<string, unknown> {
    if (rows.length !== 1)
      throw new ServiceUnavailableException(
        'Panel returned an unexpected response',
      );
    return rows[0];
  }

  private async request(
    action: string,
    params = new URLSearchParams(),
  ): Promise<Array<Record<string, unknown>>> {
    const key = this.config.get<string>('NEO4K_PANEL_API_KEY');
    if (!key)
      throw new ServiceUnavailableException('Panel API is not configured');
    const url = new URL(
      this.config.get<string>('NEO4K_PANEL_API_URL') ??
        'https://4k.online-cms.ru/api/api.php',
    );
    if (url.protocol !== 'https:')
      throw new ServiceUnavailableException('Panel API must use HTTPS');
    url.searchParams.set('action', action);
    for (const [name, value] of params) url.searchParams.set(name, value);
    url.searchParams.set('api_key', key);
    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(10000),
        cache: 'no-store',
        redirect: 'error',
      });
    } catch {
      throw new ServiceUnavailableException('Panel API is unreachable');
    }
    if (!response.ok)
      throw new ServiceUnavailableException('Panel API returned an error');
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new ServiceUnavailableException('Panel API returned invalid JSON');
    }
    const rows = Array.isArray(data) ? data : [data];
    if (
      !rows.every(
        (row) => row !== null && typeof row === 'object' && !Array.isArray(row),
      )
    ) {
      throw new ServiceUnavailableException(
        'Panel API returned an unexpected response',
      );
    }
    return rows as Array<Record<string, unknown>>;
  }
}
