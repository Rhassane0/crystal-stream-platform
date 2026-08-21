import { validateEnvironment } from './environment';

describe('validateEnvironment', () => {
  it('accepts production JWKS authentication over HTTPS', () => {
    expect(
      validateEnvironment({
        NODE_ENV: 'production',
        SUPABASE_URL: 'https://project.supabase.co',
        SUPABASE_JWKS_URL:
          'https://project.supabase.co/auth/v1/.well-known/jwks.json',
        REDIS_URL: 'rediss://redis.example.test:6380',
        ALLOW_DEMO_AUTH: 'false',
      }),
    ).toMatchObject({ NODE_ENV: 'production', ALLOW_DEMO_AUTH: 'false' });
  });

  it('treats a blank optional JWT secret as unset', () => {
    expect(validateEnvironment({ SUPABASE_JWT_SECRET: '' })).toMatchObject({
      SUPABASE_JWT_SECRET: undefined,
    });
  });

  it('requires a strong key when production remote preview is enabled', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        SUPABASE_URL: 'https://project.supabase.co',
        REDIS_URL: 'rediss://redis.example.test:6380',
        IPTV_REMOTE_PREVIEW_ENABLED: 'true',
      }),
    ).toThrow('IPTV_REMOTE_PREVIEW_KEY');

    expect(
      validateEnvironment({
        NODE_ENV: 'production',
        SUPABASE_URL: 'https://project.supabase.co',
        REDIS_URL: 'rediss://redis.example.test:6380',
        IPTV_REMOTE_PREVIEW_ENABLED: 'true',
        IPTV_REMOTE_PREVIEW_KEY: 'p'.repeat(32),
        BACKGROUND_WORKERS_ENABLED: 'false',
      }),
    ).toMatchObject({
      IPTV_REMOTE_PREVIEW_ENABLED: 'true',
      BACKGROUND_WORKERS_ENABLED: 'false',
    });
  });

  it('bounds database pool and query timeout settings', () => {
    expect(
      validateEnvironment({
        DB_POOL_MAX: '8',
        DB_QUERY_TIMEOUT_MS: '20000',
        DB_LOCK_TIMEOUT_MS: '3000',
      }),
    ).toMatchObject({
      DB_POOL_MAX: 8,
      DB_QUERY_TIMEOUT_MS: 20000,
      DB_LOCK_TIMEOUT_MS: 3000,
    });
    expect(() => validateEnvironment({ DB_POOL_MAX: '1' })).toThrow(
      'DB_POOL_MAX',
    );
    expect(() => validateEnvironment({ DB_QUERY_TIMEOUT_MS: '500' })).toThrow(
      'DB_QUERY_TIMEOUT_MS',
    );
    expect(() => validateEnvironment({ DB_LOCK_TIMEOUT_MS: '50' })).toThrow(
      'DB_LOCK_TIMEOUT_MS',
    );
  });

  it('requires explicit Stripe and IPTV configuration for hosted test checkout', () => {
    const base = {
      NODE_ENV: 'production',
      SUPABASE_URL: 'https://project.supabase.co',
      REDIS_URL: 'rediss://redis.example.test:6380',
      TEST_CHECKOUT_ENABLED: 'true',
    };
    expect(() => validateEnvironment(base)).toThrow('PAYMENT_PROVIDER');
    expect(
      validateEnvironment({
        ...base,
        PAYMENT_PROVIDER: 'stripe',
        STRIPE_SECRET_KEY: 'sk_test_configured',
        TEST_IPTV_HOST: 'https://provider.example.test',
        TEST_IPTV_USERNAME: 'test-user',
        TEST_IPTV_PASSWORD: 'test-password',
      }),
    ).toMatchObject({
      PAYMENT_PROVIDER: 'stripe',
      TEST_CHECKOUT_ENABLED: 'true',
    });
  });

  it.each([
    [{ SUPABASE_URL: 'http://project.example.test' }, 'SUPABASE_URL'],
    [
      { SUPABASE_JWKS_URL: 'http://project.example.test/jwks' },
      'SUPABASE_JWKS_URL',
    ],
    [{ SUPABASE_JWT_SECRET: 'x'.repeat(32) }, 'SUPABASE_JWT_SECRET'],
    [{ ALLOW_DEMO_AUTH: 'true' }, 'ALLOW_DEMO_AUTH'],
  ])(
    'rejects unsafe production authentication configuration %s',
    (override, field) => {
      expect(() =>
        validateEnvironment({
          NODE_ENV: 'production',
          SUPABASE_URL: 'https://project.supabase.co',
          REDIS_URL: 'rediss://redis.example.test:6380',
          ALLOW_DEMO_AUTH: 'false',
          ...override,
        }),
      ).toThrow(field);
    },
  );
});
