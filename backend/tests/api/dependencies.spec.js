/**
 * tests/api/dependencies.spec.js — the dependency graph: creating edges,
 * duplicate / self / circular rejections, listing, the graph view, deletion.
 */
const { startTestDb, stopTestDb, resetDb, rawFind, oid } = require('../helpers/db');
const { api, as, makeUser, makeService, makeDependency } = require('../helpers/api');
const Dependency = require('../../models/Dependency');

let engineer, viewer;

beforeAll(async () => {
  await startTestDb();
  await resetDb();
  engineer = await makeUser({ role: 'engineer' });
  viewer = await makeUser({ role: 'viewer' });
});
afterAll(async () => {
  await stopTestDb();
});

describe('an empty database', () => {
  it('returns empty graph and list instead of an error', async () => {
    const graph = await api.get('/api/dependencies/graph');
    expect(graph.status).toBe(200);
    expect(graph.body).toEqual({ nodes: [], edges: [] });

    const list = await api.get('/api/dependencies');
    expect(list.status).toBe(200);
    expect(list.body).toEqual({ count: 0, dependencies: [] });
  });
});

describe('POST /api/dependencies', () => {
  it('creates an edge and returns both services populated', async () => {
    const db = await makeService(engineer.token, { name: 'auth-db', type: 'database' });
    const svc = await makeService(engineer.token, { name: 'auth-api', type: 'authentication' });

    const res = await makeDependency(engineer.token, svc._id, db._id);
    expect(res.status).toBe(201);
    expect(res.body.dependency).toMatchObject({
      sourceServiceId: { name: 'auth-api' },
      dependsOnServiceId: { name: 'auth-db' },
    });

    const docs = await rawFind('dependencies', { sourceServiceId: oid(svc._id) });
    expect(docs).toHaveLength(1);
    expect(String(docs[0].dependsOnServiceId)).toBe(db._id);
  });

  it('refuses a self-dependency with 409', async () => {
    const solo = await makeService(engineer.token, { name: 'loop-of-one' });
    const res = await makeDependency(engineer.token, solo._id, solo._id);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('A service cannot depend on itself');
  });

  it('refuses the same edge twice with 409', async () => {
    const a = await makeService(engineer.token, { name: 'dup-a' });
    const b = await makeService(engineer.token, { name: 'dup-b' });
    await expect(makeDependency(engineer.token, a._id, b._id)).resolves.toMatchObject({ status: 201 });

    const again = await makeDependency(engineer.token, a._id, b._id);
    expect(again.status).toBe(409);
    expect(again.body.message).toBe('dup-a already depends on dup-b');
    await expect(Dependency.countDocuments({ sourceServiceId: a._id })).resolves.toBe(1);
  });

  it('refuses the reverse of an existing edge — that is a 2-node cycle', async () => {
    const a = await makeService(engineer.token, { name: 'one-way-a' });
    const b = await makeService(engineer.token, { name: 'one-way-b' });
    await expect(makeDependency(engineer.token, a._id, b._id)).resolves.toMatchObject({ status: 201 });

    const back = await makeDependency(engineer.token, b._id, a._id);
    expect(back.status).toBe(409);
    expect(back.body.message).toMatch(/circular dependency/);
  });

  it('refuses an unknown source service with 404', async () => {
    const target = await makeService(engineer.token, { name: 'known-target' });
    const res = await makeDependency(engineer.token, '64b7f0000000000000000000', target._id);
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Source service not found: 64b7f0000000000000000000');
  });

  it('refuses an unknown depended-on service with 404', async () => {
    const source = await makeService(engineer.token, { name: 'known-source' });
    const res = await makeDependency(engineer.token, source._id, '64b7f0000000000000000001');
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Service to depend on not found: 64b7f0000000000000000001');
  });

  it.each(['sourceServiceId', 'dependsOnServiceId'])(
    '400s when %s is not an ObjectId',
    async (field) => {
      const other = '64b7f0000000000000000000';
      const body = { sourceServiceId: other, dependsOnServiceId: other };
      body[field] = 'banana';
      const res = await as(engineer.token).post('/api/dependencies').send(body);
      expect(res.status).toBe(400);
      expect(res.body.details.errors.some((e) => e.field === field)).toBe(true);
    }
  );

  it('401s for an anonymous create and 403 for a viewer', async () => {
    await expect(api.post('/api/dependencies').send({
      sourceServiceId: '64b7f0000000000000000000',
      dependsOnServiceId: '64b7f0000000000000000001',
    })).resolves.toMatchObject({ status: 401 });

    await expect(as(viewer.token).post('/api/dependencies').send({
      sourceServiceId: '64b7f0000000000000000000',
      dependsOnServiceId: '64b7f0000000000000000001',
    })).resolves.toMatchObject({ status: 403 });
  });
});

describe('circular dependency detection', () => {
  let a, b, c, d;

  beforeAll(async () => {
    a = await makeService(engineer.token, { name: 'cycle-a' });
    b = await makeService(engineer.token, { name: 'cycle-b' });
    c = await makeService(engineer.token, { name: 'cycle-c' });
    d = await makeService(engineer.token, { name: 'cycle-d' });
  });

  it('blocks a direct 2-node cycle (B → A when A → B exists)', async () => {
    await expect(makeDependency(engineer.token, a._id, b._id)).resolves.toMatchObject({ status: 201 });
    const res = await makeDependency(engineer.token, b._id, a._id);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Adding cycle-b → cycle-a would create a circular dependency');
  });

  it('blocks a 3-node cycle (C → A through A → B → C)', async () => {
    await expect(makeDependency(engineer.token, b._id, c._id)).resolves.toMatchObject({ status: 201 });
    const res = await makeDependency(engineer.token, c._id, a._id);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/would create a circular dependency/);
  });

  it('blocks a longer detour into an existing chain (D → B when D → C exists)', async () => {
    await expect(makeDependency(engineer.token, c._id, d._id)).resolves.toMatchObject({ status: 201 });
    const res = await makeDependency(engineer.token, d._id, b._id);
    expect(res.status).toBe(409);
    await expect(Dependency.countDocuments({ sourceServiceId: d._id, dependsOnServiceId: b._id }))
      .resolves.toBe(0);
  });

  it('still allows a diamond (two paths to one leaf) — no false positive', async () => {
    const top = await makeService(engineer.token, { name: 'diamond-top' });
    const left = await makeService(engineer.token, { name: 'diamond-left' });
    const right = await makeService(engineer.token, { name: 'diamond-right' });
    const leaf = await makeService(engineer.token, { name: 'diamond-leaf', type: 'database' });

    for (const [s, t] of [[top, left], [top, right], [left, leaf], [right, leaf]]) {
      await expect(makeDependency(engineer.token, s._id, t._id)).resolves.toMatchObject({ status: 201 });
    }
  });
});

describe('GET /api/dependencies', () => {
  it('lists every edge with both ends populated', async () => {
    const res = await api.get('/api/dependencies');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(res.body.dependencies.length);
    expect(res.body.dependencies.length).toBeGreaterThan(0);
    expect(res.body.dependencies[0].sourceServiceId.name).toEqual(expect.any(String));
  });

  it('filters by serviceId on either side of the edge', async () => {
    const src = await makeService(engineer.token, { name: 'filter-src' });
    const dst = await makeService(engineer.token, { name: 'filter-dst' });
    await makeDependency(engineer.token, src._id, dst._id);

    const bySource = await api.get(`/api/dependencies?serviceId=${src._id}`);
    expect(bySource.body.count).toBe(1);
    const byTarget = await api.get(`/api/dependencies?serviceId=${dst._id}`);
    expect(byTarget.body.count).toBe(1);
    expect(byTarget.body.dependencies[0]._id).toBe(bySource.body.dependencies[0]._id);
  });

  it('returns an empty list for a service with no edges', async () => {
    const lonely = await makeService(engineer.token, { name: 'lonely-service' });
    const res = await api.get(`/api/dependencies?serviceId=${lonely._id}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ count: 0, dependencies: [] });
  });
});

describe('GET /api/dependencies/graph', () => {
  it('returns nodes and edges in graph form', async () => {
    const res = await api.get('/api/dependencies/graph');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.nodes)).toBe(true);
    expect(res.body.nodes[0]).toMatchObject({ name: expect.any(String), rto: expect.any(Number) });
    expect(res.body.edges.length).toBe(await Dependency.countDocuments());
    expect(Object.keys(res.body.edges[0]).sort()).toEqual(['dependsOnServiceId', 'sourceServiceId']);
  });

});

describe('DELETE /api/dependencies/:id', () => {
  it('removes the edge and returns 204', async () => {
    const s = await makeService(engineer.token, { name: 'unlink-src' });
    const t = await makeService(engineer.token, { name: 'unlink-dst' });
    const created = await makeDependency(engineer.token, s._id, t._id);
    const id = created.body.dependency._id;

    const res = await as(engineer.token).delete(`/api/dependencies/${id}`);
    expect(res.status).toBe(204);
    await expect(Dependency.findById(id)).resolves.toBeNull();
  });

  it('404s when the edge is already gone', async () => {
    const res = await as(engineer.token).delete('/api/dependencies/64b7f0000000000000000000');
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Dependency not found');
  });

  it('400s on a malformed id and 403 for a viewer', async () => {
    await expect(as(engineer.token).delete('/api/dependencies/nope')).resolves.toMatchObject({ status: 400 });
    await expect(as(viewer.token).delete('/api/dependencies/64b7f0000000000000000000'))
      .resolves.toMatchObject({ status: 403 });
  });

  it('is protected by a unique index at the database level too', async () => {
    const s = await makeService(engineer.token, { name: 'index-src' });
    const t = await makeService(engineer.token, { name: 'index-dst' });
    await Dependency.create({ sourceServiceId: s._id, dependsOnServiceId: t._id });
    await expect(Dependency.create({ sourceServiceId: s._id, dependsOnServiceId: t._id }))
      .rejects.toMatchObject({ code: 11000 });
  });
});
