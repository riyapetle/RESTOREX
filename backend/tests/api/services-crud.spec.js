/**
 * tests/api/services-crud.spec.js — Service CRUD through the HTTP API,
 * with every write re-read straight from MongoDB so "200 OK" cannot hide a
 * document that was never actually saved.
 */
const { startTestDb, stopTestDb, resetDb, rawFind } = require('../helpers/db');
const { api, as, makeUser, makeService, makeDependency } = require('../helpers/api');
const Service = require('../../models/Service');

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

describe('POST /api/services', () => {
  it('creates a service and stores it in MongoDB', async () => {
    const res = await as(engineer.token)
      .post('/api/services')
      .send({ name: 'payments-api', type: 'payment', rto: 30, rpo: 5, description: 'card handling' });

    expect(res.status).toBe(201);
    expect(res.body.service).toMatchObject({
      name: 'payments-api',
      type: 'payment',
      status: 'healthy',
      rto: 30,
      rpo: 5,
    });
    expect(res.body.service._id).toEqual(expect.any(String));

    const docs = await rawFind('services', { name: 'payments-api' });
    expect(docs).toHaveLength(1);
    expect(docs[0].type).toBe('payment');
    expect(docs[0].rto).toBe(30);
    expect(docs[0].createdAt).toBeInstanceOf(Date);
  });

  it('trims the name and rejects a duplicate name with 409', async () => {
    const first = await makeService(engineer.token, { name: '  ledger-db  ' });
    expect(first.name).toBe('ledger-db');

    const dup = await as(engineer.token)
      .post('/api/services')
      .send({ name: 'ledger-db', type: 'database', rto: 10, rpo: 1 });
    expect(dup.status).toBe(409);
    expect(dup.body.message).toMatch(/Duplicate value for:/);
  });

  it('coerces numeric strings for rto/rpo', async () => {
    const res = await as(engineer.token)
      .post('/api/services')
      .send({ name: 'string-numbers', type: 'backend', rto: '45', rpo: '0' });
    expect(res.status).toBe(201);
    expect(res.body.service.rto).toBe(45);
    expect(res.body.service.rpo).toBe(0);
  });
});

describe('GET /api/services', () => {
  it('returns a count and the list sorted by name', async () => {
    const res = await api.get('/api/services');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(res.body.services.length);
    const names = res.body.services.map((s) => s.name);
    expect(names).toEqual([...names].sort());
  });

  it('filters by status and by type', async () => {
    await makeService(engineer.token, { name: 'broken-cache', type: 'storage', status: 'failed' });
    const failed = await api.get('/api/services?status=failed');
    expect(failed.status).toBe(200);
    expect(failed.body.services.map((s) => s.name)).toContain('broken-cache');
    expect(failed.body.services.every((s) => s.status === 'failed')).toBe(true);

    const storage = await api.get('/api/services?type=storage');
    expect(storage.body.services.every((s) => s.type === 'storage')).toBe(true);
  });

  it('combines filters and search', async () => {
    const res = await api.get('/api/services?status=failed&type=storage&search=cache');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.services[0].name).toBe('broken-cache');
  });

  it('searches case-insensitively', async () => {
    const res = await api.get('/api/services?search=PAYMENTS');
    expect(res.body.count).toBe(1);
    expect(res.body.services[0].name).toBe('payments-api');
  });

  it('returns an empty list (not an error) when nothing matches', async () => {
    const res = await api.get('/api/services?search=nothing-here-at-all');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ count: 0, services: [] });
  });

  it('rejects an unknown status filter with 400', async () => {
    const res = await api.get('/api/services?status=exploded');
    expect(res.status).toBe(400);
    expect(res.body.details.errors[0].field).toBe('status');
  });

  it('does not crash on regex metacharacters in ?search=', async () => {
    const res = await api.get('/api/services?search=(unclosed');
    expect(res.status).toBeLessThan(500);
    expect(res.body.count).toBe(0);
  });

  it('treats a regex-looking search as plain text, not a pattern', async () => {
    await makeService(engineer.token, { name: 'dot.service' });
    const res = await api.get('/api/services?search=dot%2Eservice');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    // "dot*service" must NOT match "dot.service" as a regex would
    const asPattern = await api.get('/api/services?search=dot.*service');
    expect(asPattern.body.count).toBe(0);
  });
});

describe('GET /api/services/:id', () => {
  it('returns the service plus its dependsOn and dependents', async () => {
    const db = await makeService(engineer.token, { name: 'primary-db', type: 'database' });
    const core = await makeService(engineer.token, { name: 'core-api', type: 'backend' });
    const dep = await makeDependency(engineer.token, core._id, db._id);
    expect(dep.status).toBe(201);

    const onDb = await api0get(db._id);
    expect(onDb.body.service.name).toBe('primary-db');
    expect(onDb.body.dependents.map((s) => s.name)).toEqual(['core-api']);
    expect(onDb.body.dependsOn).toEqual([]);

    const onApi = await api0get(core._id);
    expect(onApi.body.dependsOn.map((s) => s.name)).toEqual(['primary-db']);
    expect(onApi.body.dependents).toEqual([]);
  });

  it('404s a valid-but-nonexistent ObjectId', async () => {
    const res = await api.get('/api/services/64b7f0000000000000000000');
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Service not found');
  });
});

function api0get(id) {
  return api.get(`/api/services/${id}`);
}

describe('PATCH /api/services/:id', () => {
  it('updates the given fields only, and persists them', async () => {
    const svc = await makeService(engineer.token, { name: 'patchable', rto: 60, rpo: 15 });
    const res = await as(engineer.token).patch(`/api/services/${svc._id}`).send({ status: 'warning', rto: 120 });

    expect(res.status).toBe(200);
    expect(res.body.service).toMatchObject({ status: 'warning', rto: 120, rpo: 15, name: 'patchable' });
    await expect(Service.findById(svc._id)).resolves.toMatchObject({ status: 'warning', rto: 120 });
  });

  it('rejects an update that changes nothing with 400', async () => {
    const svc = await makeService(engineer.token, { name: 'no-fields' });
    const res = await as(engineer.token).patch(`/api/services/${svc._id}`).send({ unrelated: true });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Provide at least one field to update: name, type, status, rto, rpo, description');
  });

  it('runs schema validators on update (rto out of range is refused)', async () => {
    const svc = await makeService(engineer.token, { name: 'validate-on-update' });
    const res = await as(engineer.token).patch(`/api/services/${svc._id}`).send({ rto: 99999 });
    expect(res.status).toBe(400);
    expect(res.body.details.errors[0].message).toMatch(/rto must be 0–10080/);
  });

  it('ignores fields outside the allow-list (role-style injection attempt)', async () => {
    const svc = await makeService(engineer.token, { name: 'ignore-extra' });
    const res = await as(engineer.token)
      .patch(`/api/services/${svc._id}`)
      .send({ description: 'changed', _id: '64b7f0000000000000000000' });
    expect(res.status).toBe(200);
    expect(res.body.service._id).toBe(svc._id);
    expect(res.body.service.description).toBe('changed');
  });
});

describe('DELETE /api/services/:id', () => {
  it('deletes for an admin and removes the document from MongoDB', async () => {
    const svc = await makeService(engineer.token, { name: 'doomed-service' });
    const res = await as(admin.token).delete(`/api/services/${svc._id}`);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    await expect(Service.findById(svc._id)).resolves.toBeNull();
  });

  it('blocks deletion while dependency links still reference the service', async () => {
    const db = await makeService(engineer.token, { name: 'pinned-db', type: 'database' });
    const front = await makeService(engineer.token, { name: 'pinned-api' });
    await makeDependency(engineer.token, front._id, db._id);

    const res = await as(admin.token).delete(`/api/services/${db._id}`);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/1 dependency link/);
    await expect(Service.findById(db._id)).resolves.not.toBeNull();
  });

  it('404s when deleting a service that does not exist', async () => {
    const res = await as(admin.token).delete('/api/services/64b7f0000000000000000000');
    expect(res.status).toBe(404);
  });
});
