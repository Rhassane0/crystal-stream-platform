import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { SignJWT } from 'jose';
import { createSecretKey } from 'node:crypto';
import request from 'supertest';
import { AuthModule } from '../src/auth/auth.module';
import { CustomersController } from '../src/customers/customers.controller';
import { CustomersService } from '../src/customers/customers.service';

describe('customer authorization (e2e)', () => {
  const userId = '10000000-0000-4000-8000-000000000001';
  const secret = 'customer-e2e-secret-must-be-at-least-32-characters';
  const issuer = 'http://127.0.0.1:54321/auth/v1';
  const getDashboard = jest.fn().mockResolvedValue({
    profile: { display_name: 'Customer', locale: 'en' },
    subscriptions: [],
    orders: [],
  });
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              NODE_ENV: 'test',
              SUPABASE_URL: 'http://127.0.0.1:54321',
              SUPABASE_JWT_SECRET: secret,
              ALLOW_DEMO_AUTH: 'false',
            }),
          ],
        }),
        AuthModule,
      ],
      controllers: [CustomersController],
      providers: [{ provide: CustomersService, useValue: { getDashboard } }],
    }).compile();

    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    app.setGlobalPrefix('v1');
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => app.close());

  it('rejects anonymous, forged, and demo-header requests', async () => {
    await request(app.getHttpServer()).get('/v1/me/dashboard').expect(401);
    await request(app.getHttpServer())
      .get('/v1/me/dashboard')
      .set('Authorization', 'Bearer forged-token')
      .expect(401);
    await request(app.getHttpServer())
      .get('/v1/me/dashboard')
      .set('x-demo-user-id', userId)
      .expect(401);
    expect(getDashboard).not.toHaveBeenCalled();
  });

  it('uses the verified token subject and email for customer data', async () => {
    const token = await new SignJWT({
      email: 'customer@example.test',
      role: 'authenticated',
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(issuer)
      .setAudience('authenticated')
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(createSecretKey(Buffer.from(secret, 'utf8')));

    const response = await request(app.getHttpServer())
      .get('/v1/me/dashboard')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(getDashboard).toHaveBeenCalledWith(userId);
    expect(response.body.profile).toMatchObject({
      display_name: 'Customer',
      email: 'customer@example.test',
    });
  });
});
