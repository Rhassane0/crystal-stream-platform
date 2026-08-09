import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { IptvModule } from '../iptv/iptv.module';
import { NotificationWorkerService } from './notification-worker.service';
import { ResendEmailService } from './resend-email.service';

@Module({
  imports: [AuditModule, IptvModule],
  providers: [ResendEmailService, NotificationWorkerService],
  exports: [ResendEmailService],
})
export class NotificationsModule {}
