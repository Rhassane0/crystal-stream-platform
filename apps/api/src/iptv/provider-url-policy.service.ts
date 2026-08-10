import {
  BadRequestException,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { lookup as nodeLookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export const PROVIDER_DNS_LOOKUP = Symbol('PROVIDER_DNS_LOOKUP');

export type ProviderDnsLookup = (
  hostname: string,
) => Promise<ReadonlyArray<{ address: string; family: number }>>;

const defaultLookup: ProviderDnsLookup = (hostname) =>
  nodeLookup(hostname, { all: true, verbatim: true });

/**
 * Keeps API-side provider requests on the public Internet. This prevents a
 * customer-supplied Xtream/M3U URL from becoming an easy request path to the
 * API host's loopback, private network, or cloud metadata endpoints.
 *
 * Production deployments still need an outbound firewall because DNS can
 * change between this resolution and the HTTP client's own connection.
 */
@Injectable()
export class ProviderUrlPolicyService {
  private readonly lookup: ProviderDnsLookup;

  constructor(
    @Optional()
    @Inject(PROVIDER_DNS_LOOKUP)
    lookup?: ProviderDnsLookup,
  ) {
    this.lookup = lookup ?? defaultLookup;
  }

  async assertAllowed(input: string | URL): Promise<URL> {
    const url = input instanceof URL ? input : new URL(input);
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new BadRequestException('Provider URL must use HTTP or HTTPS');
    }

    if (this.privateNetworksAllowed()) return url;

    const hostname = this.unbracket(url.hostname).toLowerCase();
    if (
      !hostname ||
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local')
    ) {
      throw new BadRequestException('Private provider URLs are not allowed');
    }

    if (isIP(hostname)) {
      this.assertPublicAddress(hostname);
      return url;
    }

    let addresses: ReadonlyArray<{ address: string; family: number }>;
    try {
      addresses = await this.lookup(hostname);
    } catch {
      throw new ServiceUnavailableException(
        'Provider hostname could not be resolved',
      );
    }
    if (!addresses.length) {
      throw new ServiceUnavailableException(
        'Provider hostname could not be resolved',
      );
    }
    for (const { address } of addresses) this.assertPublicAddress(address);
    return url;
  }

  private assertPublicAddress(address: string): void {
    const normalized = this.unbracket(address).toLowerCase();
    const mappedV4 = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
    if (mappedV4) {
      this.assertPublicAddress(mappedV4);
      return;
    }
    const version = isIP(normalized);
    const blocked =
      version === 4
        ? this.isBlockedIpv4(normalized)
        : version === 6
          ? this.isBlockedIpv6(normalized)
          : true;
    if (blocked) {
      throw new BadRequestException('Private provider URLs are not allowed');
    }
  }

  private isBlockedIpv4(address: string): boolean {
    const octets = address.split('.').map(Number);
    if (
      octets.length !== 4 ||
      octets.some(
        (value) => !Number.isInteger(value) || value < 0 || value > 255,
      )
    ) {
      return true;
    }
    const [a, b, c] = octets;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 0 && c === 2) ||
      (a === 192 && b === 88 && c === 99) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113) ||
      a >= 224
    );
  }

  private isBlockedIpv6(address: string): boolean {
    if (address === '::' || address === '::1') return true;
    const first = this.firstIpv6Hextet(address);
    return (
      (first & 0xfe00) === 0xfc00 ||
      (first & 0xffc0) === 0xfe80 ||
      (first & 0xff00) === 0xff00 ||
      address.startsWith('2001:db8:') ||
      address === '2001:db8::'
    );
  }

  private firstIpv6Hextet(address: string): number {
    const value = Number.parseInt(address.split(':', 1)[0] || '0', 16);
    return Number.isFinite(value) ? value : 0;
  }

  private unbracket(value: string): string {
    return value.startsWith('[') && value.endsWith(']')
      ? value.slice(1, -1)
      : value;
  }

  private privateNetworksAllowed(): boolean {
    return (
      process.env.NODE_ENV !== 'production' &&
      process.env.IPTV_ALLOW_PRIVATE_NETWORKS === 'true'
    );
  }
}
