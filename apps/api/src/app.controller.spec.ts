import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('service metadata', () => {
    it('returns the service identity', () => {
      expect(appController.getServiceInfo()).toEqual({
        name: 'iptv-platform-api',
        status: 'ok',
        version: '0.1.0',
      });
    });
  });
});
