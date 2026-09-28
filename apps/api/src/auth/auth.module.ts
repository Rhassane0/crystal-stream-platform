import { Module } from '@nestjs/common';
import { CustomerAuthGuard } from './customer-auth.guard';
import { SupabaseAuthService } from './supabase-auth.service';
import { AdminAuthGuard } from './admin-auth.guard';

@Module({
  providers: [CustomerAuthGuard, AdminAuthGuard, SupabaseAuthService],
  exports: [CustomerAuthGuard, AdminAuthGuard, SupabaseAuthService],
})
export class AuthModule {}
