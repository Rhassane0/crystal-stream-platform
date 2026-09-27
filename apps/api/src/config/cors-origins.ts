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
