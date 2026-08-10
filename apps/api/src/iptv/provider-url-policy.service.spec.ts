import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ProviderDnsLookup,
  ProviderUrlPolicyService,
} from './provider-url-policy.service';

describe('ProviderUrlPolicyService', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalAllowPrivate = process.env.IPTV_ALLOW_PRIVATE_NETWORKS;

  afterEach(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalAllowPrivate === undefined) {
      delete process.env.IPTV_ALLOW_PRIVATE_NETWORKS;
    } else {
      process.env.IPTV_ALLOW_PRIVATE_NETWORKS = originalAllowPrivate;
    }
  });

  it.each([
    'http://127.0.0.1/playlist.m3u',
    'http://169.254.169.254/latest/meta-data',
    'http://10.0.0.5/player_api.php',
    'http://192.168.1.2/get.php',
    'http://[::1]/playlist.m3u',
    'http://[fc00::1]/playlist.m3u',
  ])('rejects private or special-use provider target %s', async (url) => {
    const policy = new ProviderUrlPolicyService();

    await expect(policy.assertAllowed(url)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects a hostname when any resolved address is private', async () => {
    const lookup: ProviderDnsLookup = jest.fn(async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '10.10.0.8', family: 4 },
    ]);
    const policy = new ProviderUrlPolicyService(lookup);

    await expect(
      policy.assertAllowed('https://provider.test/get.php'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts a hostname only when every resolved address is public', async () => {
    const lookup: ProviderDnsLookup = jest.fn(async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
    ]);
    const policy = new ProviderUrlPolicyService(lookup);

    await expect(
      policy.assertAllowed('https://provider.test/get.php'),
    ).resolves.toEqual(new URL('https://provider.test/get.php'));
  });

  it('fails closed when provider DNS cannot be resolved', async () => {
    const lookup: ProviderDnsLookup = jest.fn(async () => {
      throw new Error('DNS unavailable');
    });
    const policy = new ProviderUrlPolicyService(lookup);

    await expect(
      policy.assertAllowed('https://missing.test/get.php'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('allows an explicit private-network override outside production only', async () => {
    process.env.NODE_ENV = 'development';
    process.env.IPTV_ALLOW_PRIVATE_NETWORKS = 'true';
    const policy = new ProviderUrlPolicyService();
    await expect(
      policy.assertAllowed('http://192.168.1.10/playlist.m3u'),
    ).resolves.toEqual(new URL('http://192.168.1.10/playlist.m3u'));

    process.env.NODE_ENV = 'production';
    await expect(
      policy.assertAllowed('http://192.168.1.10/playlist.m3u'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
