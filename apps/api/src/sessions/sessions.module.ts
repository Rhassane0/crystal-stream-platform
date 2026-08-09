import { Module } from '@nestjs/common';
import { PlayerSessionGuard } from './player-session.guard';
import { PlayerSessionStore } from './player-session-store.service';

@Module({
  providers: [PlayerSessionStore, PlayerSessionGuard],
  exports: [PlayerSessionStore, PlayerSessionGuard],
})
export class SessionsModule {}
