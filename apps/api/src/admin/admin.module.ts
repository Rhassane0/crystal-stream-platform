import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { IptvModule } from '../iptv/iptv.module';
import { AdminController } from './admin.controller';

@Module({
  imports: [AuthModule, DatabaseModule, IptvModule],
  controllers: [AdminController],
})
export class AdminModule {}
