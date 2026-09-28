import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticatedRequest } from './customer-auth.guard';
import { SupabaseAuthService } from './supabase-auth.service';

@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    private readonly auth: SupabaseAuthService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = /^Bearer\s+(.+)$/i.exec(
      request.headers.authorization ?? '',
    )?.[1];
    if (!token)
      throw new UnauthorizedException('Admin access token is required');
    const user = await this.auth.verifyAccessToken(token);
    const allowed = new Set(
      (this.config.get<string>('ADMIN_USER_IDS') ?? '')
        .split(',')
        .map((id) => id.trim().toLowerCase())
        .filter(Boolean),
    );
    const allowedEmails = new Set(
      (this.config.get<string>('ADMIN_EMAILS') ?? '')
        .split(',')
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean),
    );
    if (
      !allowed.has(user.id.toLowerCase()) &&
      !allowedEmails.has(user.email?.toLowerCase() ?? '')
    )
      throw new ForbiddenException(
        'Admin access is not enabled for this account',
      );
    request.authenticatedUser = user;
    return true;
  }
}
