import { Test, TestingModule } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { rmSync } from 'fs';
import { AppModule } from '../src/app.module';
import { APP_OPTIONS, configureApp } from '../src/setup';

// The database and downloads live in a temporary folder (see vitest-e2e.config.ts)
describe('Spooty (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    if (!process.env.SPOOTY_E2E_DIR) {
      throw new Error('Run with: npm run test:e2e (uses a temporary database)');
    }
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    // Set up exactly like main.ts
    app =
      moduleFixture.createNestApplication<NestExpressApplication>(APP_OPTIONS);
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    if (process.env.SPOOTY_E2E_DIR) {
      rmSync(process.env.SPOOTY_E2E_DIR, { recursive: true, force: true });
    }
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

  describe('protection against other web pages', () => {
    it('refuses a form posted by another site', async () => {
      await request(app.getHttpServer())
        .post('/api/playlist')
        .set('Origin', 'https://evil.example')
        .type('form')
        .send({ spotifyUrl: 'https://open.spotify.com/album/x' })
        .expect(403);
      await request(app.getHttpServer())
        .get('/api/playlist')
        .expect(200)
        .expect([]);
    });

    it('does not read form bodies at all', () => {
      return request(app.getHttpServer())
        .post('/api/usb/eject')
        .type('form')
        .send({ volume: '/Volumes/KEY' })
        .expect(400)
        .expect((res) => expect(res.body.message).toBe('volume is required'));
    });

    it('refuses a domain pointed to this computer (DNS rebinding)', () => {
      return request(app.getHttpServer())
        .get('/api/playlist')
        .set('Host', 'evil.example:3000')
        .expect(403);
    });

    it('accepts the requests of its own page', () => {
      // 400 and not 403: the request went through, the body is what is wrong
      return request(app.getHttpServer())
        .put('/api/playlist/1')
        .set('Host', 'localhost:3000')
        .set('Origin', 'http://localhost:3000')
        .send({ active: 'yes' })
        .expect(400);
    });

    it('no longer retries anything on a GET', () => {
      return request(app.getHttpServer()).get('/api/track/retry/1').expect(404);
    });

    it('refuses the websocket to another site', () => {
      return request(app.getHttpServer())
        .get('/socket.io/?EIO=4&transport=polling')
        .set('Origin', 'https://evil.example')
        .expect(403);
    });

    it('opens the websocket to its own page', () => {
      return request(app.getHttpServer())
        .get('/socket.io/?EIO=4&transport=polling')
        .set('Host', 'localhost:3000')
        .set('Origin', 'http://localhost:3000')
        .expect(200);
    });
  });
});
