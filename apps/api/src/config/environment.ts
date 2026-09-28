import { z } from 'zod';

const environmentSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3002),
    WEB_ORIGIN: z.url().default('http://localhost:3000'),
    ADMIN_ORIGIN: z.url().default('http://localhost:3001'),
    DATABASE_URL: z
      .string()
      .min(1)
      .default('postgresql://postgres:postgres@127.0.0.1:54322/postgres'),
    DB_POOL_MAX: z.coerce.number().int().min(2).max(50).default(10),
    DB_QUERY_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(120000)
      .default(15000),
    DB_LOCK_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(60000)
      .default(5000),
    REDIS_URL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.url().optional(),
    ),
    BACKGROUND_WORKERS_ENABLED: z.enum(['true', 'false']).default('true'),
    WORKER_ROLE: z.enum(['all', 'api', 'catalog']).default('all'),
    CATALOG_QUEUE_ENABLED: z.enum(['true', 'false']).default('true'),
    CATALOG_REQUEST_REFRESH_ENABLED: z.enum(['true', 'false']).default('true'),
    IPTV_PROVIDER_MAX_CONCURRENT: z.coerce
      .number()
      .int()
      .min(1)
      .max(20)
      .default(2),
    IPTV_PROVIDER_MAX_WAITING: z.coerce
      .number()
      .int()
      .min(0)
      .max(500)
      .default(20),
    IPTV_PROVIDER_WAIT_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(120000)
      .default(30000),
    IPTV_PROVIDER_LEASE_MS: z.coerce
      .number()
      .int()
      .min(10000)
      .max(600000)
      .default(300000),
    PLAYER_SESSION_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(30)
      .max(3600)
      .default(120),
    SUPABASE_URL: z.url().default('http://127.0.0.1:54321'),
    SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
    SUPABASE_SECRET_KEY: z.string().optional(),
    SUPABASE_JWT_SECRET: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().min(32).optional(),
    ),
    SUPABASE_JWKS_URL: z.url().optional(),
    IPTV_ENCRYPTION_KEY: z.string().optional(),
    IPTV_FINGERPRINT_KEY: z.string().optional(),
    IPTV_REMOTE_PREVIEW_ENABLED: z.enum(['true', 'false']).default('false'),
    IPTV_REMOTE_PREVIEW_KEY: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().min(32).optional(),
    ),
    ALLOW_DEMO_AUTH: z.enum(['true', 'false']).default('false'),
    ENABLE_SWAGGER: z.enum(['true', 'false']).default('false'),
    STRIPE_PUBLISHABLE_KEY: z.string().startsWith('pk_').optional(),
    STRIPE_SECRET_KEY: z.string().startsWith('sk_').optional(),
    STRIPE_WEBHOOK_SECRET: z.string().startsWith('whsec_').optional(),
    PAYMENT_PROVIDER: z.enum(['disabled', 'stripe']).default('disabled'),
    TEST_CHECKOUT_ENABLED: z.enum(['true', 'false']).default('false'),
    RESEND_API_KEY: z.string().startsWith('re_').optional(),
    EMAIL_FROM: z.string().email().default('onboarding@resend.dev'),
    EMAIL_PROVIDER: z.enum(['disabled', 'resend']).default('disabled'),
    TEST_IPTV_HOST: z.url().optional(),
    TEST_IPTV_USERNAME: z.string().min(1).optional(),
    TEST_IPTV_PASSWORD: z.string().min(1).optional(),
    TEST_IPTV_POOL_URLS_JSON: z.string().optional(),
    NEO4K_PANEL_API_KEY: z.string().min(1).optional(),
    ADMIN_USER_IDS: z.string().default(''),
    ADMIN_EMAILS: z.string().default(''),
    PANEL_CHECKOUT_ENABLED: z.enum(['true', 'false']).default('false'),
    PANEL_CHECKOUT_SUCCESS_URL: z
      .url()
      .default('http://localhost:3000/profile'),
    PANEL_CHECKOUT_CANCEL_URL: z
      .url()
      .default('http://localhost:3000/profile?payment=cancelled'),
    NEO4K_PANEL_API_URL: z
      .url()
      .default('https://4k.online-cms.ru/api/api.php'),
    TEST_CHECKOUT_SUCCESS_URL: z
      .url()
      .default('http://localhost:3000/dashboard?payment=success'),
    TEST_CHECKOUT_CANCEL_URL: z
      .url()
      .default('http://localhost:3000/manage-playlist?payment=cancelled'),
  })
  .superRefine((environment, context) => {
    if (environment.PANEL_CHECKOUT_ENABLED === 'true') {
      if (
        environment.PAYMENT_PROVIDER !== 'stripe' ||
        !environment.STRIPE_SECRET_KEY?.startsWith('sk_test_') ||
        !environment.NEO4K_PANEL_API_KEY
      ) {
        context.addIssue({
          code: 'custom',
          path: ['PANEL_CHECKOUT_ENABLED'],
          message:
            'Panel checkout requires Stripe test mode and a server-side panel key',
        });
      }
      if (
        new URL(environment.PANEL_CHECKOUT_SUCCESS_URL).origin !==
        new URL(environment.WEB_ORIGIN).origin
      ) {
        context.addIssue({
          code: 'custom',
          path: ['PANEL_CHECKOUT_SUCCESS_URL'],
          message:
            'Panel checkout must return to the configured website origin',
        });
      }
    }
    if (environment.NODE_ENV !== 'production') return;

    if (!environment.REDIS_URL) {
      context.addIssue({
        code: 'custom',
        path: ['REDIS_URL'],
        message: 'Production requires Redis for player session enforcement',
      });
    } else if (
      !['redis:', 'rediss:'].includes(new URL(environment.REDIS_URL).protocol)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['REDIS_URL'],
        message: 'Redis URL must use the redis or rediss protocol',
      });
    }

    if (new URL(environment.SUPABASE_URL).protocol !== 'https:') {
      context.addIssue({
        code: 'custom',
        path: ['SUPABASE_URL'],
        message: 'Production Supabase URL must use HTTPS',
      });
    }
    if (
      environment.SUPABASE_JWKS_URL &&
      new URL(environment.SUPABASE_JWKS_URL).protocol !== 'https:'
    ) {
      context.addIssue({
        code: 'custom',
        path: ['SUPABASE_JWKS_URL'],
        message: 'Production Supabase JWKS URL must use HTTPS',
      });
    }
    if (environment.SUPABASE_JWT_SECRET) {
      context.addIssue({
        code: 'custom',
        path: ['SUPABASE_JWT_SECRET'],
        message: 'Production must verify Supabase JWTs through JWKS',
      });
    }
    if (environment.ALLOW_DEMO_AUTH === 'true') {
      context.addIssue({
        code: 'custom',
        path: ['ALLOW_DEMO_AUTH'],
        message: 'Demo authentication cannot be enabled in production',
      });
    }
    if (
      environment.IPTV_REMOTE_PREVIEW_ENABLED === 'true' &&
      !environment.IPTV_REMOTE_PREVIEW_KEY
    ) {
      context.addIssue({
        code: 'custom',
        path: ['IPTV_REMOTE_PREVIEW_KEY'],
        message: 'Remote IPTV preview requires a staging key',
      });
    }
    if (
      environment.PAYMENT_PROVIDER === 'stripe' &&
      !environment.STRIPE_WEBHOOK_SECRET &&
      environment.TEST_CHECKOUT_ENABLED !== 'true'
    ) {
      context.addIssue({
        code: 'custom',
        path: ['STRIPE_WEBHOOK_SECRET'],
        message: 'Production Stripe webhooks require a signing secret',
      });
    }
    if (environment.TEST_CHECKOUT_ENABLED === 'true') {
      if (environment.PAYMENT_PROVIDER !== 'stripe') {
        context.addIssue({
          code: 'custom',
          path: ['PAYMENT_PROVIDER'],
          message: 'Test checkout requires the Stripe payment provider',
        });
      }
      if (!environment.STRIPE_SECRET_KEY) {
        context.addIssue({
          code: 'custom',
          path: ['STRIPE_SECRET_KEY'],
          message: 'Test checkout requires a Stripe secret key',
        });
      }
      const hasLegacyCredential =
        environment.TEST_IPTV_HOST &&
        environment.TEST_IPTV_USERNAME &&
        environment.TEST_IPTV_PASSWORD;
      if (!environment.TEST_IPTV_POOL_URLS_JSON && !hasLegacyCredential) {
        context.addIssue({
          code: 'custom',
          path: ['TEST_IPTV_POOL_URLS_JSON'],
          message: 'Test checkout requires temporary IPTV inventory',
        });
      }
    }
    if (
      environment.EMAIL_PROVIDER === 'resend' &&
      !environment.RESEND_API_KEY
    ) {
      context.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'Resend email delivery requires RESEND_API_KEY',
      });
    }
  });

export type Environment = z.infer<typeof environmentSchema>;

export function validateEnvironment(raw: Record<string, unknown>): Environment {
  return environmentSchema.parse(raw);
}
