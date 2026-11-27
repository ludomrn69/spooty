import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// Never touch the real database nor the real downloads: set before the app is loaded
const workDir = mkdtempSync(join(tmpdir(), 'spooty-e2e-'));
process.env.DB_PATH = join(workDir, 'db.sqlite');
process.env.DOWNLOADS_PATH = join(workDir, 'downloads');
process.env.FE_PATH = workDir;

const { AppModule } = require('./../src/app.module');

describe('Spooty (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    rmSync(workDir, { recursive: true, force: true });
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

  it('refuses to copy to a folder that is not a USB key', () => {
    return request(app.getHttpServer())
      .post('/api/usb/eject')
      .send({ volume: '/' })
      .expect(400);
  });
});
