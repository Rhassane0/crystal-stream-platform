import { dirname } from 'node:path';
import Fastify, { type FastifyPluginCallback } from 'fastify';
import { corsOptionsFor, corsOrigins, isAppClientPath } from './cors-origins';
describe('Tizen CORS configuration', () => {
  it('retains the existing origin allowlist when not configured', () => {
    expect(corsOrigins({})).toEqual([
      'http://localhost:3000',
      'http://localhost:3001',
    ]);
  });
  it('adds only explicitly configured origins', () => {
    expect(
      corsOrigins({
        TIZEN_CORS_ORIGINS: 'http://127.0.0.1:8766,https://tv.example.com',
      }),
    ).toContain('http://127.0.0.1:8766');
  });
  it.each([
    '*',
    'null',
    'https://tv.example.com/path',
    'https://user:pass@tv.example.com',
  ])('rejects unsafe origin %s', (origin) => {
    expect(() => corsOrigins({ TIZEN_CORS_ORIGINS: origin })).toThrow();
  });
});

describe('per-path CORS for the device API', () => {
  it.each([
    '/v1/mobile/session',
    '/v1/mobile/session/refresh',
    '/v1/device-sessions',
    '/v1/device-sessions/catalog?kind=vod&offset=0',
    '/v1/device-sessions/heartbeat',
    '/v1/devices/bootstrap',
    '/v1/device-activations/redeem',
    '/v1/health/ready',
  ])('treats %s as a device endpoint', (url) => {
    expect(isAppClientPath(url)).toBe(true);
    expect(corsOptionsFor(url, [])).toEqual({
      origin: '*',
      credentials: false,
    });
  });
  it.each([
    '/v1/me/dashboard',
    '/v1/admin/users',
    '/v1/mobile/sessions-export',
    '/v1/device-sessionsx',
    '/v1/checkout',
  ])('keeps the website allowlist for %s', (url) => {
    expect(isAppClientPath(url)).toBe(false);
    expect(corsOptionsFor(url, ['https://web.example'])).toEqual({
      origin: ['https://web.example'],
      credentials: true,
    });
  });

  // The same plugin and delegator main.ts registers, over real HTTP.
  type CorsDelegatorOptions = {
    delegator: (
      request: { url?: string },
      callback: (error: Error | null, options: object) => void,
    ) => void;
  };
  async function server() {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const cors = require(
      require.resolve('@fastify/cors', {
        paths: [dirname(require.resolve('@nestjs/platform-fastify'))],
      }),
    ) as { default: FastifyPluginCallback<CorsDelegatorOptions> };
    const app = Fastify();
    await app.register(cors.default, {
      delegator: (
        request: { url?: string },
        callback: (error: Error | null, options: object) => void,
      ) =>
        callback(
          null,
          corsOptionsFor(request.url ?? '', ['https://web.example']),
        ),
    });
    app.post('/v1/mobile/session', () => ({ ok: true }));
    app.get('/v1/me/dashboard', () => ({ ok: true }));
    await app.ready();
    return app;
  }
  const preflight = (url: string, origin: string) => ({
    method: 'OPTIONS' as const,
    url,
    headers: {
      origin,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'authorization,content-type',
    },
  });

  it.each(['http://127.0.0.1:8766', 'null', 'file://', 'https://any.example'])(
    'lets origin %s call the device API without credentials',
    async (origin) => {
      const app = await server();
      const response = await app.inject(
        preflight('/v1/mobile/session', origin),
      );
      expect(response.statusCode).toBe(204);
      expect(response.headers['access-control-allow-origin']).toBe('*');
      expect(
        response.headers['access-control-allow-credentials'],
      ).toBeUndefined();
      await app.close();
    },
  );
  it('does not open website endpoints to other origins', async () => {
    const app = await server();
    const denied = await app.inject(
      preflight('/v1/me/dashboard', 'https://evil.example'),
    );
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    const allowed = await app.inject(
      preflight('/v1/me/dashboard', 'https://web.example'),
    );
    expect(allowed.headers['access-control-allow-origin']).toBe(
      'https://web.example',
    );
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    await app.close();
  });
});
