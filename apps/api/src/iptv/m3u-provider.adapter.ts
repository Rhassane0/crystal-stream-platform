import {
  Inject,
  Injectable,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  CatalogCategory,
  CatalogItem,
  CatalogSnapshot,
} from './domain/catalog';
import { IptvCredential } from './domain/credential';
import { ProviderCircuitBreakerService } from './provider-circuit-breaker.service';
import { ProviderUrlPolicyService } from './provider-url-policy.service';

type Fetcher = typeof fetch;

export const M3U_FETCHER = Symbol('M3U_FETCHER');

@Injectable()
export class M3uProviderAdapter {
  private static readonly MAX_PLAYLIST_BYTES = 10 * 1024 * 1024;

  constructor(
    @Inject(M3U_FETCHER)
    private readonly fetcher: Fetcher = globalThis.fetch,
    private readonly circuitBreaker: ProviderCircuitBreakerService = new ProviderCircuitBreakerService(),
    private readonly urlPolicy: ProviderUrlPolicyService = new ProviderUrlPolicyService(),
  ) {}

  async fetchCatalog(
    credential: Extract<IptvCredential, { type: 'm3u' }>,
  ): Promise<CatalogSnapshot> {
    return this.circuitBreaker.execute('m3u', () =>
      this.fetchCatalogUnsafe(credential),
    );
  }

  private async fetchCatalogUnsafe(
    credential: Extract<IptvCredential, { type: 'm3u' }>,
  ): Promise<CatalogSnapshot> {
    const text = await this.download(credential.url);
    const items = this.parse(text, credential.url);
    const groups = new Map<string, CatalogCategory>();
    const groupCounts = new Map<string, number>();
    for (const item of items) {
      if (item.categoryId) {
        const key = `${item.kind}:${item.categoryId}`;
        groupCounts.set(key, (groupCounts.get(key) ?? 0) + 1);
        if (!groups.has(key)) {
          groups.set(key, {
            id: item.categoryId,
            name: item.categoryId,
            kind: item.kind,
          });
        }
      }
    }
    return {
      provider: 'm3u',
      fetchedAt: new Date(),
      categories: [...groups.values()].map((category) => ({
        ...category,
        itemCount: groupCounts.get(`${category.kind}:${category.id}`) ?? 0,
      })),
      items,
    };
  }

  private async download(url: string): Promise<string> {
    await this.urlPolicy.assertAllowed(url);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await this.fetcher(url, {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
        headers: {
          Accept: 'audio/x-mpegurl, application/vnd.apple.mpegurl, text/plain',
        },
      });
      if (!response.ok) throw new Error(`M3U returned HTTP ${response.status}`);
      const declaredLength = Number(response.headers.get('content-length'));
      if (
        Number.isFinite(declaredLength) &&
        declaredLength > M3uProviderAdapter.MAX_PLAYLIST_BYTES
      ) {
        throw new PayloadTooLargeException('M3U playlist is too large');
      }
      if (!response.body) throw new Error('M3U response body is empty');
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > M3uProviderAdapter.MAX_PLAYLIST_BYTES) {
          await reader.cancel();
          throw new PayloadTooLargeException('M3U playlist is too large');
        }
        chunks.push(value);
      }
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    } catch (error) {
      if (error instanceof PayloadTooLargeException) throw error;
      throw new ServiceUnavailableException(
        error instanceof Error && error.name === 'AbortError'
          ? 'M3U provider timed out'
          : 'M3U provider request failed',
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private parse(text: string, sourceUrl: string): CatalogItem[] {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
    const items: CatalogItem[] = [];
    let metadata:
      { title: string; attributes: Record<string, string> } | undefined;
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith('#EXTINF:')) {
        metadata = this.parseExtInf(line);
        continue;
      }
      if (line.startsWith('#')) continue;
      if (!metadata) continue;
      try {
        const streamUrl = new URL(line, sourceUrl);
        if (!['http:', 'https:'].includes(streamUrl.protocol)) {
          metadata = undefined;
          continue;
        }
        const title = metadata.attributes['tvg-name'] || metadata.title;
        if (!title) {
          metadata = undefined;
          continue;
        }
        const idSource = metadata.attributes['tvg-id'] || streamUrl.toString();
        const path = streamUrl.pathname.toLowerCase();
        const kind = path.includes('/movie/')
          ? 'vod'
          : path.includes('/series/')
            ? 'series'
            : 'live';
        items.push({
          id: createHash('sha256').update(idSource).digest('hex').slice(0, 24),
          title,
          kind,
          categoryId: metadata.attributes['group-title'] || undefined,
          streamUrl: streamUrl.toString(),
          logoUrl: this.httpUrlOrUndefined(metadata.attributes['tvg-logo']),
        });
      } catch {
        // Ignore malformed stream entries while preserving the rest of the playlist.
      }
      metadata = undefined;
    }
    return items;
  }

  private parseExtInf(line: string): {
    title: string;
    attributes: Record<string, string>;
  } {
    const comma = line.indexOf(',');
    const attributesPart = comma >= 0 ? line.slice(0, comma) : line;
    const title = comma >= 0 ? line.slice(comma + 1).trim() : '';
    const attributes: Record<string, string> = {};
    for (const match of attributesPart.matchAll(/([\w-]+)="([^"]*)"/g)) {
      attributes[match[1].toLowerCase()] = match[2].trim();
    }
    return { title, attributes };
  }

  private httpUrlOrUndefined(value?: string): string | undefined {
    if (!value) return undefined;
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol)
        ? url.toString()
        : undefined;
    } catch {
      return undefined;
    }
  }
}
