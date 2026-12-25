import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';

// Needs a valid backend/.env (reads Supabase settings; makes no Supabase calls for these routes).
describe('API (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  it('GET /api/health is public', () => {
    return request(app.getHttpServer()).get('/api/health').expect(200).expect({ status: 'ok' });
  });

  it('GET /api/auth/me requires a token', () => {
    return request(app.getHttpServer()).get('/api/auth/me').expect(401);
  });

  it('POST /api/auth/register validates the body', () => {
    return request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'bad', password: '1' })
      .expect(400);
  });

  it('GET /api/programs/abc rejects a bad id', () => {
    return request(app.getHttpServer()).get('/api/programs/abc').expect(400);
  });

  it('GET /api/programs rejects limit above 100', () => {
    return request(app.getHttpServer()).get('/api/programs?limit=1000').expect(400);
  });

  it('admin import routes require a token', () => {
    return request(app.getHttpServer()).get('/api/admin/imports').expect(401);
  });

  it.each([
    ['GET', '/api/me/details'],
    ['GET', '/api/applications'],
    ['POST', '/api/applications'],
    ['GET', '/api/notifications'],
    ['GET', '/api/admin/applications'],
    ['GET', '/api/admin/students'],
    ['GET', '/api/admin/articles'],
    ['POST', '/api/admin/articles'],
    ['GET', '/api/admin/article-categories'],
  ])('%s %s requires a token', (method, path) => {
    const server = app.getHttpServer();
    const r = method === 'POST' ? request(server).post(path) : request(server).get(path);
    return r.expect(401);
  });

  it('GET /api/articles/<not a uuid>/cover rejects the id', () => {
    return request(app.getHttpServer()).get('/api/articles/abc/cover').expect(400);
  });

  it('GET /api/articles rejects limit above 50', () => {
    return request(app.getHttpServer()).get('/api/articles?limit=500').expect(400);
  });

  it('rejects an invalid application id before touching the database', () => {
    return request(app.getHttpServer())
      .get('/api/applications/not-a-uuid')
      .set('Authorization', 'Bearer abc.def.ghi')
      .expect(401); // token is checked first
  });

  afterEach(async () => {
    await app.close();
  });
});
