import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import {
  PlayerSessionStore,
  UnauthorizedPlayerSessionError,
  ValidatedPlayerSession,
} from './player-session-store.service';

export interface PlayerAuthenticatedRequest extends FastifyRequest {
  playerSession?: ValidatedPlayerSession;
}

@Injectable()
export class PlayerSessionGuard implements CanActivate {
  constructor(private readonly sessions: PlayerSessionStore) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<PlayerAuthenticatedRequest>();
    const authorization = request.headers.authorization;
    const [scheme, token] = authorization?.split(' ') ?? [];
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw new UnauthorizedException('Player session token is required');
    }
    try {
      request.playerSession = await this.sessions.validateAndRefresh(token);
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedPlayerSessionError) {
        throw new UnauthorizedException('Player session is invalid or expired');
      }
      throw error;
    }
  }
}
