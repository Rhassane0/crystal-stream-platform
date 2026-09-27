export function corsOrigins(environment: NodeJS.ProcessEnv): string[] {
  const origins = [
    environment.WEB_ORIGIN ?? 'http://localhost:3000',
    environment.ADMIN_ORIGIN ?? 'http://localhost:3001',
  ];
  for (const origin of (environment.TIZEN_CORS_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)) {
    const url = new URL(origin);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.origin !== origin ||
      url.username ||
      url.password
    ) {
      throw new Error(
        'TIZEN_CORS_ORIGINS must contain explicit HTTP(S) origins',
      );
    }
    origins.push(origin);
  }
  return [...new Set(origins)];
}

/**
 * Endpoints called only by the device apps (phone, TV, Tizen, iOS). They
 * authenticate exclusively with an `Authorization: Bearer` token (the API
 * reads no cookies), so any origin may call them: a packaged Tizen widget, an
 * emulator or a browser preview sends an origin no allowlist can predict
 * (often `null` or `file://`).
 */
const APP_CLIENT_PATHS = [
  '/v1/mobile/session',
  '/v1/device-sessions',
  '/v1/devices/bootstrap',
  '/v1/device-activations/redeem',
  '/v1/health',
];

export function isAppClientPath(url: string): boolean {
  const path = url.split('?')[0];
  return APP_CLIENT_PATHS.some(
    (prefix) => path === prefix || path.startsWith(prefix + '/'),
  );
}

/** Per-request CORS: open, credential-free CORS for the device API; the
    website allowlist with credentials for everything else. */
export function corsOptionsFor(url: string, websiteOrigins: string[]) {
  return isAppClientPath(url)
    ? { origin: '*', credentials: false }
    : { origin: websiteOrigins, credentials: true };
}
