import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import { FastifyRequest } from 'fastify';
import { AuthenticatedUser } from './auth-user';
import { SupabaseAuthService } from './supabase-auth.service';

export interface AuthenticatedRequest extends FastifyRequest {
  authenticatedUser?: AuthenticatedUser;
}

@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(
    private readonly auth: SupabaseAuthService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractBearerToken(request.headers.authorization);

    if (token) {
      request.authenticatedUser = await this.auth.verifyAccessToken(token);
      return true;
    }

    const demoUserId = request.headers['x-demo-user-id'];
    if (
      this.isDemoAuthEnabled() &&
      typeof demoUserId === 'string' &&
      isUUID(demoUserId)
    ) {
      request.authenticatedUser = { id: demoUserId, role: 'demo' };
      return true;
    }

    throw new UnauthorizedException('A customer access token is required');
  }

  private extractBearerToken(value: string | undefined): string | undefined {
    const match = /^Bearer\s+(.+)$/i.exec(value ?? '');
    return match?.[1];
  }

  private isDemoAuthEnabled(): boolean {
    return (
      this.config.get<string>('NODE_ENV') !== 'production' &&
      this.config.get<string>('ALLOW_DEMO_AUTH') === 'true'
    );
  }
}
