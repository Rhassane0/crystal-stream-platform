import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { createRemoteJWKSet, JWTPayload } from 'jose';
import { createSecretKey } from 'node:crypto';
import { isUUID } from 'class-validator';
import { AuthenticatedUser } from './auth-user';

@Injectable()
export class SupabaseAuthService {
  private readonly issuer: string;
  private readonly supabaseUrl: string;
  private readonly publishableKey?: string;
  private readonly jwks: Promise<ReturnType<typeof createRemoteJWKSet>>;
  private readonly localSecret?: ReturnType<typeof createSecretKey>;

  constructor(config: ConfigService) {
    const supabaseUrl = config
      .getOrThrow<string>('SUPABASE_URL')
      .replace(/\/$/, '');
    this.supabaseUrl = supabaseUrl;
    this.publishableKey = config.get<string>('SUPABASE_PUBLISHABLE_KEY');
    this.issuer = `${supabaseUrl}/auth/v1`;
    const jwksUrl =
      config.get<string>('SUPABASE_JWKS_URL') ??
      `${this.issuer}/.well-known/jwks.json`;
    this.jwks = import('jose').then(({ createRemoteJWKSet }) =>
      createRemoteJWKSet(new URL(jwksUrl)),
    );

    const localJwtSecret = config.get<string>('SUPABASE_JWT_SECRET');
    this.localSecret = localJwtSecret
      ? createSecretKey(Buffer.from(localJwtSecret, 'utf8'))
      : undefined;
  }

  async verifyAccessToken(token: string): Promise<AuthenticatedUser> {
    try {
      const { payload } = await this.verify(token);
      const userId = payload.sub;
      if (!userId || !isUUID(userId) || payload.aud !== 'authenticated') {
        throw new UnauthorizedException('Invalid access token');
      }

      return {
        id: userId,
        email: typeof payload.email === 'string' ? payload.email : undefined,
        role: typeof payload.role === 'string' ? payload.role : undefined,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      const verifiedUser = await this.verifyThroughSupabase(token);
      if (verifiedUser) return verifiedUser;
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }

  private async verifyThroughSupabase(
    token: string,
  ): Promise<AuthenticatedUser | undefined> {
    if (!this.publishableKey) return undefined;
    try {
      const response = await fetch(`${this.supabaseUrl}/auth/v1/user`, {
        headers: {
          apikey: this.publishableKey,
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) return undefined;
      const user = (await response.json()) as {
        id?: string;
        email?: string;
        role?: string;
      };
      if (!user.id || !isUUID(user.id)) return undefined;
      return { id: user.id, email: user.email, role: user.role };
    } catch {
      return undefined;
    }
  }

  private async verify(token: string): Promise<{ payload: JWTPayload }> {
    const issuers = this.issuer.startsWith('http://')
      ? [
          this.issuer,
          this.issuer.includes('127.0.0.1')
            ? this.issuer.replace('127.0.0.1', 'localhost')
            : this.issuer.replace('localhost', '127.0.0.1'),
        ]
      : this.issuer;
    const { jwtVerify } = await import('jose');
    const key = this.localSecret ?? (await this.jwks);
    return jwtVerify(token, key, {
      issuer: issuers,
      audience: 'authenticated',
    });
  }
}
