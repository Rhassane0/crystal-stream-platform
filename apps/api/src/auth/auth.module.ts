import { Module } from '@nestjs/common';
import { CustomerAuthGuard } from './customer-auth.guard';
import { SupabaseAuthService } from './supabase-auth.service';

@Module({
  providers: [CustomerAuthGuard, SupabaseAuthService],
  exports: [CustomerAuthGuard, SupabaseAuthService],
})
export class AuthModule {}
