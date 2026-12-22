/**
 * tests/api/services-validation.spec.js — the unhappy path for /api/services:
 * role authorisation, malformed bodies, and bad/absent ids.
 */
const { startTestDb, stopTestDb, resetDb } = require('../helpers/db');
const { api, as, makeUser, makeService } = require('../helpers/api');

const VALID = { name: 'valid-service', type: 'backend', rto: 60, rpo: 15 };

let engineer, admin, viewer;

beforeAll(async () => {
  await startTestDb();
  await resetDb();
  engineer = await makeUser({ role: 'engineer' });
  admin = await makeUser({ role: 'admin' });
  viewer = await makeUser({ role: 'viewer' });
});
afterAll(async () => {
  await stopTestDb();
});

describe('role authorisation', () => {
  it('refuses an anonymous create with 401', async () => {
    const res = await api.post('/api/services').send(VALID);
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/Authentication required/);
  });

  it('refuses a viewer create with 403', async () => {
    const res = await as(viewer.token).post('/api/services').send({ ...VALID, name: 'viewer-attempt' });
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/is not allowed to do this/);
  });

  it('refuses an engineer delete with 403 (delete is admin-only)', async () => {
    const svc = await makeService(engineer.token, { name: 'engineer-cannot-delete' });
    const res = await as(engineer.token).delete(`/api/services/${svc._id}`);
    expect(res.status).toBe(403);
    await expect(api.get(`/api/services/${svc._id}`)).resolves.toMatchObject({ status: 200 });
  });

  it('lets an engineer create/update and an admin delete', async () => {
    const created = await as(engineer.token).post('/api/services').send({ ...VALID, name: 'happy-path-svc' });
    expect(created.status).toBe(201);
    const patched = await as(engineer.token)
      .patch(`/api/services/${created.body.service._id}`)
      .send({ status: 'warning' });
    expect(patched.status).toBe(200);
    const deleted = await as(admin.token).delete(`/api/services/${created.body.service._id}`);
    expect(deleted.status).toBe(204);
  });

  it('allows anonymous reads (documented design: reads are public)', async () => {
    const res = await api.get('/api/services');
    expect(res.status).toBe(200);
  });
});

describe('invalid request bodies', () => {
  it.each([
    ['empty body', {}],
    ['missing name', { type: 'backend', rto: 60, rpo: 15 }],
    ['missing type', { name: 'x1', rto: 60, rpo: 15 }],
    ['missing rto', { name: 'x1', type: 'backend', rpo: 15 }],
    ['missing rpo', { name: 'x1', type: 'backend', rto: 60 }],
    ['unknown type', { ...VALID, type: 'mainframe' }],
    ['unknown status', { ...VALID, status: 'on-fire' }],
    ['negative rto', { ...VALID, rto: -1 }],
    ['rto above one week', { ...VALID, rto: 10081 }],
    ['rpo above one week', { ...VALID, rpo: 20000 }],
    ['non-numeric rto', { ...VALID, rto: 'soon' }],
    ['1-character name', { ...VALID, name: 'a' }],
    ['name longer than 80 chars', { ...VALID, name: 'n'.repeat(81) }],
    ['description longer than 500 chars', { ...VALID, description: 'd'.repeat(501) }],
  ])('rejects %s with 400 and a field-level message', async (_label, body) => {
    const res = await as(engineer.token).post('/api/services').send(body);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
    expect(res.body.details.errors.length).toBeGreaterThan(0);
  });

  it('names the offending field for a bad enum', async () => {
    const res = await as(engineer.token).post('/api/services').send({ ...VALID, type: 'mainframe' });
    const error = res.body.details.errors.find((e) => e.field === 'type');
    expect(error).toBeDefined();
    expect(error.message).toMatch(/type must be one of:/);
  });

  it('rejects a JSON array body with 400', async () => {
    const res = await as(engineer.token).post('/api/services').send([{ name: 'sneaky' }]);
    expect(res.status).toBe(400);
  });

  it('accepts the edge values rto=0 and rpo=10080', async () => {
    const res = await as(engineer.token)
      .post('/api/services')
      .send({ ...VALID, name: 'edge-boundaries', rto: 0, rpo: 10080 });
    expect(res.status).toBe(201);
    expect(res.body.service).toMatchObject({ rto: 0, rpo: 10080 });
  });
});

describe('malformed and nonexistent ids', () => {
  const BAD_ID = 'not-an-objectid';

  it('400s a non-ObjectId on GET, PATCH and DELETE', async () => {
    for (const call of [
      () => api.get(`/api/services/${BAD_ID}`),
      () => as(engineer.token).patch(`/api/services/${BAD_ID}`).send({ status: 'warning' }),
      () => as(admin.token).delete(`/api/services/${BAD_ID}`),
    ]) {
      const res = await call();
      expect(res.status).toBe(400);
      expect(res.body.details.errors[0].field).toBe('id');
    }
  });

  it('404s a well-formed id that is not in the database', async () => {
    const missing = '64b7f0000000000000000000';
    await expect(as(engineer.token).patch(`/api/services/${missing}`).send({ status: 'warning' }))
      .resolves.toMatchObject({ status: 404, body: { message: 'Service not found' } });
  });

  it('400s a bad id in a query filter', async () => {
    const res = await api.get('/api/dependencies?serviceId=banana');
    expect(res.status).toBe(400);
  });
});
