import { corsOrigins } from './cors-origins';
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
