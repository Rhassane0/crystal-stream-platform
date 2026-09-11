import { ConfigService } from '@nestjs/config';
import { SignJWT } from 'jose';
import { createSecretKey } from 'node:crypto';
import { SupabaseAuthService } from './supabase-auth.service';

describe('SupabaseAuthService', () => {
  const secret = 'local-test-secret-must-be-at-least-32-characters';
  const userId = '10000000-0000-4000-8000-000000000001';
  const issuer = 'http://127.0.0.1:54321/auth/v1';

  function createService(): SupabaseAuthService {
    const values = {
      SUPABASE_URL: 'http://127.0.0.1:54321',
      SUPABASE_JWT_SECRET: secret,
    };
    const config = {
      get: <T>(key: keyof typeof values) => values[key] as T,
      getOrThrow: <T>(key: keyof typeof values) => values[key] as T,
    } as ConfigService;
    return new SupabaseAuthService(config);
  }

  async function createToken(audience: string = 'authenticated') {
    return new SignJWT({
      email: 'customer@example.test',
      role: 'authenticated',
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(createSecretKey(Buffer.from(secret, 'utf8')));
  }

  it('accepts a valid Supabase customer access token', async () => {
    await expect(
      createService().verifyAccessToken(await createToken()),
    ).resolves.toEqual({
      id: userId,
      email: 'customer@example.test',
      role: 'authenticated',
    });
  });

  it('rejects a token for a different audience', async () => {
    await expect(
      createService().verifyAccessToken(await createToken('service_role')),
    ).rejects.toThrow('Invalid or expired access token');
  });
});
