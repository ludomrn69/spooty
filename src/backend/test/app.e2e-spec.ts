import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { rmSync } from 'fs';
import { AppModule } from '../src/app.module';

// The database and downloads live in a temporary folder (see vitest-e2e.config.ts)
describe('Spooty (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    if (!process.env.SPOOTY_E2E_DIR) {
      throw new Error('Run with: npm run test:e2e (uses a temporary database)');
    }
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    rmSync(process.env.SPOOTY_E2E_DIR, { recursive: true, force: true });
  });

  it('answers on /api', () => {
    return request(app.getHttpServer())
      .get('/api')
      .expect(200)
      .expect('ONLINE');
  });

  it('starts with no playlist', () => {
    return request(app.getHttpServer())
      .get('/api/playlist')
      .expect(200)
      .expect([]);
  });

  it('only accepts a Spotify URL when adding a playlist', () => {
    return request(app.getHttpServer())
      .post('/api/playlist')
      .send({ name: 'x' })
      .expect(400);
  });

  it('only accepts the subscription flag when updating a playlist', () => {
    return request(app.getHttpServer())
      .put('/api/playlist/1')
      .send({ name: '../x' })
      .expect(400);
  });

  it('refuses to eject something that is not a USB key', () => {
    return request(app.getHttpServer())
      .post('/api/usb/eject')
      .send({ volume: '/' })
      .expect(400);
  });
});
