import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ExecutionContext } from '@nestjs/common';
import { AdminAuthGuard } from './admin-auth.guard';

describe('AdminAuthGuard', () => {
  const id = '10000000-0000-4000-8000-000000000001';
  const auth = {
    verifyAccessToken: jest
      .fn()
      .mockResolvedValue({ id, email: 'admin@example.test' }),
  };
  const config = new ConfigService({ ADMIN_USER_IDS: id });
  const guard = new AdminAuthGuard(auth as never, config);
  const context = (authorization?: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ headers: { authorization } }),
      }),
    }) as ExecutionContext;

  it('requires a verified token', async () => {
    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('allows only a configured Supabase account ID', async () => {
    await expect(guard.canActivate(context('Bearer token'))).resolves.toBe(
      true,
    );
    const denied = new AdminAuthGuard(
      auth as never,
      new ConfigService({ ADMIN_USER_IDS: '' }),
    );
    await expect(
      denied.canActivate(context('Bearer token')),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows an explicitly configured account email', async () => {
    const byEmail = new AdminAuthGuard(
      auth as never,
      new ConfigService({ ADMIN_EMAILS: 'admin@example.test' }),
    );
    await expect(byEmail.canActivate(context('Bearer token'))).resolves.toBe(
      true,
    );
  });
});
