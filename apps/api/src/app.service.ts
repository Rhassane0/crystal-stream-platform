import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getServiceInfo() {
    return {
      name: 'iptv-platform-api',
      status: 'ok',
      version: '0.1.0',
    } as const;
  }
}
