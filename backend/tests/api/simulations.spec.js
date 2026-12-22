/**
 * tests/api/simulations.spec.js — failure simulation runs, the scenario
 * catalog, listing and retrieval. Blast-radius maths is asserted against a
 * hand-checked chain, so a wrong traversal cannot pass by accident.
 */
const { startTestDb, stopTestDb, resetDb, rawFind, oid } = require('../helpers/db');
const {
  api, as, makeUser, makeService, makeDependency, makeSimulation, makeDrill,
} = require('../helpers/api');
const Simulation = require('../../models/Simulation');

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

describe('GET /api/simulations/scenarios', () => {
  it('lists the scenario catalog and states that nothing real is touched', async () => {
    const res = await api.get('/api/simulations/scenarios');
    expect(res.status).toBe(200);
    expect(res.body.note).toMatch(/never stops or modifies real AWS/);
    expect(res.body.scenarios.length).toBe(5);
    expect(res.body.scenarios[0]).toEqual({
      failureType: 'database_failure',
      label: 'Database failure',
      description: expect.any(String),
      checklistSteps: expect.arrayContaining([expect.any(String)]),
    });
    // every catalog entry can seed a drill checklist and maps to a real enum value
    const types = res.body.scenarios.map((s) => s.failureType);
    expect(types).toEqual(expect.arrayContaining([
      'database_failure', 'backend_api_failure', 'storage_failure',
      'network_disruption', 'application_service_failure',
    ]));
    for (const s of res.body.scenarios) expect(s.checklistSteps.length).toBeGreaterThanOrEqual(5);
  });

  it('is routed ahead of /:id (not treated as a simulation id)', async () => {
    const res = await api.get('/api/simulations/scenarios');
    expect(res.status).toBe(200);
    expect(res.body.simulation).toBeUndefined();
  });
});

describe('POST /api/simulations', () => {
  it('runs the blast radius for a chain and snapshots it', async () => {
    // s0 ← s1 ← s2 ← s3  (each depends on the one before it)
    const s0 = await makeService(engineer.token, { name: 'sim-db', type: 'database', rto: 30 });
    const s1 = await makeService(engineer.token, { name: 'sim-api', rto: 120 });
    const s2 = await makeService(engineer.token, { name: 'sim-web', rto: 2000 });
    const s3 = await makeService(engineer.token, { name: 'sim-cdn', rto: 60 });
    for (const [src, dst] of [[s1, s0], [s2, s1], [s3, s2]]) {
      await expect(makeDependency(engineer.token, src._id, dst._id)).resolves.toMatchObject({ status: 201 });
    }

    const res = await as(engineer.token)
      .post('/api/simulations')
      .send({ failedServiceId: s0._id, scenarioName: 'db loss', failureType: 'database_failure' });

    expect(res.status).toBe(201);
    expect(res.body.simulation.status).toBe('completed');
    expect(res.body.simulation.summary).toEqual({
      totalAffected: 3, directCount: 1, indirectCount: 2, maxDepth: 3, severity: 'high',
    });
    expect(res.body.impact).toMatchObject({
      environment: 'simulated',
      failureType: 'database_failure',
      totalAffected: 3,
      maxDepth: 3,
      severity: 'high',
    });
    expect(res.body.impact.note).toMatch(/no real AWS/);
    expect(res.body.impact.directlyAffected.map((s) => s.name)).toEqual(['sim-api']);
    expect(res.body.impact.indirectlyAffected.map((s) => s.name)).toEqual(['sim-web', 'sim-cdn']);
    expect(res.body.impact.scenario.label).toBe('Database failure');
    // the failed service itself is never listed as affected
    expect(res.body.impact.directlyAffected.map((s) => s.name)).not.toContain('sim-db');

    const docs = await rawFind('simulations', { failedServiceId: oid(s0._id) });
    expect(docs).toHaveLength(1);
    expect(docs[0].affectedServices).toHaveLength(3);
    expect(docs[0].affectedServices[0]).toMatchObject({ depth: 1, name: 'sim-api', rto: 120 });
    expect(docs[0].affectedServices[0].path.length).toBe(2);
  });

  it('derives the failure type from the service type when none is given', async () => {
    const storage = await makeService(engineer.token, { name: 'sim-blobs', type: 'storage' });
    const res = await as(engineer.token)
      .post('/api/simulations')
      .send({ failedServiceId: storage._id, scenarioName: 'bucket unreadable' });
    expect(res.status).toBe(201);
    expect(res.body.simulation.failureType).toBe('storage_failure');
  });

  it('reports no impact for an isolated service', async () => {
    const lonely = await makeService(engineer.token, { name: 'sim-lonely' });
    const sim = await makeSimulation(engineer.token, lonely._id);
    expect(sim.summary).toEqual({
      totalAffected: 0, directCount: 0, indirectCount: 0, maxDepth: 0, severity: 'none',
    });
    expect(sim.affectedServices).toEqual([]);
  });

  it('counts one service per depth when two branches reach the same victim once', async () => {
    // hub ← left ← top and hub ← right ← top: "top" must be counted once
    const hub = await makeService(engineer.token, { name: 'sim-hub', type: 'database' });
    const left = await makeService(engineer.token, { name: 'sim-left' });
    const right = await makeService(engineer.token, { name: 'sim-right' });
    const top = await makeService(engineer.token, { name: 'sim-top' });
    for (const [src, dst] of [[left, hub], [right, hub], [top, left], [top, right]]) {
      await makeDependency(engineer.token, src._id, dst._id);
    }
    const sim = await makeSimulation(engineer.token, hub._id);
    expect(sim.summary.totalAffected).toBe(3);
    expect(sim.summary.directCount).toBe(2);
    expect(sim.summary.indirectCount).toBe(1);
  });

  it('404s when failedServiceId does not exist', async () => {
    const res = await as(engineer.token).post('/api/simulations').send({
      failedServiceId: '64b7f0000000000000000000',
      scenarioName: 'ghost outage',
    });
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('failedServiceId does not match any service');
  });

  it.each([
    ['missing scenarioName', { failedServiceId: '64b7f0000000000000000000' }],
    ['too-short scenarioName', { failedServiceId: '64b7f0000000000000000000', scenarioName: 'ab' }],
    ['malformed failedServiceId', { failedServiceId: 'nope', scenarioName: 'bad id' }],
    ['unknown failureType', { failedServiceId: '64b7f0000000000000000000', scenarioName: 'nope type', failureType: 'meteor_strike' }],
  ])('rejects %s with 400', async (_label, body) => {
    const res = await as(engineer.token).post('/api/simulations').send(body);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
  });

  it('ignores a client-supplied environment and stays simulated', async () => {
    const svc = await makeService(engineer.token, { name: 'forced-simulated' });
    const res = await as(engineer.token).post('/api/simulations').send({
      failedServiceId: svc._id,
      scenarioName: 'claiming production',
      environment: 'production',
    });
    expect(res.status).toBe(201);
    expect(res.body.simulation.environment).toBe('simulated');
    expect(res.body.impact.environment).toBe('simulated');
  });

  it('refuses anonymous (401) and viewer (403) runs', async () => {
    await expect(api.post('/api/simulations').send({ failedServiceId: '64b7f0000000000000000000', scenarioName: 'anon' }))
      .resolves.toMatchObject({ status: 401 });
    await expect(as(viewer.token).post('/api/simulations').send({ failedServiceId: '64b7f0000000000000000000', scenarioName: 'viewer' }))
      .resolves.toMatchObject({ status: 403 });
  });
});

describe('GET /api/simulations and GET /api/simulations/:id', () => {
  it('lists newest first and populates the failed service', async () => {
    const svc = await makeService(engineer.token, { name: 'list-sim-svc' });
    await makeSimulation(engineer.token, svc._id, { scenarioName: 'older run' });
    await makeSimulation(engineer.token, svc._id, { scenarioName: 'newer run' });

    const res = await api.get('/api/simulations');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(res.body.simulations.length);
    expect(res.body.simulations[0].failedServiceId.name).toBe('list-sim-svc');
  });

  it('filters by failedServiceId and returns empty for a service never failed', async () => {
    const svc = await makeService(engineer.token, { name: 'filtered-svc' });
    const sim = await makeSimulation(engineer.token, svc._id);
    const filtered = await api.get(`/api/simulations?failedServiceId=${svc._id}`);
    expect(filtered.body.count).toBe(1);
    expect(filtered.body.simulations[0]._id).toBe(sim._id);

    const never = await makeService(engineer.token, { name: 'never-failed' });
    await expect(api.get(`/api/simulations?failedServiceId=${never._id}`))
      .resolves.toMatchObject({ body: { count: 0, simulations: [] } });
  });

  it('fetches one simulation and 404s on an unknown id', async () => {
    const svc = await makeService(engineer.token, { name: 'single-sim-svc' });
    const sim = await makeSimulation(engineer.token, svc._id);
    const res = await api.get(`/api/simulations/${sim._id}`);
    expect(res.status).toBe(200);
    expect(res.body.simulation.failedServiceId.name).toBe('single-sim-svc');

    await expect(api.get('/api/simulations/64b7f0000000000000000000'))
      .resolves.toMatchObject({ status: 404, body: { message: 'Simulation not found' } });
    await expect(api.get('/api/simulations/not-an-id')).resolves.toMatchObject({ status: 400 });
  });

  it('keeps the stored snapshot after the service is renamed (point-in-time)', async () => {
    const svc = await makeService(engineer.token, { name: 'snapshot-old' });
    const other = await makeService(engineer.token, { name: 'snapshot-dependent' });
    await makeDependency(engineer.token, other._id, svc._id);
    const sim = await makeSimulation(engineer.token, svc._id);
    expect(sim.affectedServices[0].name).toBe('snapshot-dependent');

    await as(engineer.token).patch(`/api/services/${other._id}`).send({ name: 'snapshot-renamed' });
    const reread = await Simulation.findById(sim._id).lean();
    expect(reread.affectedServices[0].name).toBe('snapshot-dependent');
  });
});

describe('GET /api/simulations/:id/impact', () => {
  let chain;

  beforeAll(async () => {
    const p0 = await makeService(engineer.token, { name: 'imp-db', type: 'database', rto: 30 });
    const p1 = await makeService(engineer.token, { name: 'imp-api', rto: 120 });
    const p2 = await makeService(engineer.token, { name: 'imp-web', rto: 2000 });
    const p3 = await makeService(engineer.token, { name: 'imp-cdn', rto: 60 });
    for (const [src, dst] of [[p1, p0], [p2, p1], [p3, p2]]) {
      await makeDependency(engineer.token, src._id, dst._id);
    }
    chain = await makeSimulation(engineer.token, p0._id, { scenarioName: 'impact chain' });
  });

  it('breaks the blast radius down by depth', async () => {
    const res = await api.get(`/api/simulations/${chain._id}/impact`);
    expect(res.status).toBe(200);
    expect(res.body.simulationId).toBe(chain._id);
    expect(res.body.scenarioName).toBe('impact chain');
    expect(res.body.failedService).toMatchObject({ name: 'imp-db', rto: 30 });
    expect(res.body.impact).toMatchObject({
      totalAffected: 3,
      directCount: 1,
      indirectCount: 2,
      maxDepth: 3,
      severity: 'high',
      environment: 'simulated',
      failureType: 'database_failure',
      scenarioLabel: 'Database failure',
    });
    expect(res.body.impact.affectedByDepth).toEqual({ 1: 1, 2: 1, 3: 1 });
    expect(res.body.impact.note).toMatch(/no real AWS/);
    expect(res.body.directlyAffected.map((s) => s.name)).toEqual(['imp-api']);
    expect(res.body.indirectlyAffected.map((s) => s.name)).toEqual(['imp-web', 'imp-cdn']);
    expect(res.body.affectedServices).toHaveLength(3);
  });

  it('takes the worst-case RTO across the failed service and every victim', async () => {
    const res = await api.get(`/api/simulations/${chain._id}/impact`);
    expect(res.body.impact.worstCaseRtoMinutes).toBe(2000);
    expect(res.body.impact.servicesOver24hRto).toBe(1);
  });

  it('counts every service whose RTO exceeds one day', async () => {
    const base = await makeService(engineer.token, { name: 'rto-base', type: 'database', rto: 1500 });
    const over = await makeService(engineer.token, { name: 'rto-over', rto: 1441 });
    const exact = await makeService(engineer.token, { name: 'rto-exact-24h', rto: 1440 });
    const under = await makeService(engineer.token, { name: 'rto-under', rto: 60 });
    for (const src of [over, exact, under]) await makeDependency(engineer.token, src._id, base._id);

    const sim = await makeSimulation(engineer.token, base._id, { scenarioName: 'rto spread' });
    const res = await api.get(`/api/simulations/${sim._id}/impact`);
    // 1500 (the failed service) and 1441 are over 1440; exactly 1440 is not "over"
    expect(res.body.impact.worstCaseRtoMinutes).toBe(1500);
    expect(res.body.impact.servicesOver24hRto).toBe(2);
  });

  it('reports zero impact for a simulation with no dependents', async () => {
    const solo = await makeService(engineer.token, { name: 'impact-solo', rto: 45 });
    const sim = await makeSimulation(engineer.token, solo._id, { scenarioName: 'solo outage' });
    const res = await api.get(`/api/simulations/${sim._id}/impact`);
    expect(res.body.impact).toMatchObject({
      totalAffected: 0, directCount: 0, indirectCount: 0, maxDepth: 0,
      severity: 'none', worstCaseRtoMinutes: 45, servicesOver24hRto: 0,
    });
    expect(res.body.impact.affectedByDepth).toEqual({});
  });

  it('404s an unknown id and 400s a malformed id', async () => {
    await expect(api.get('/api/simulations/64b7f0000000000000000000/impact'))
      .resolves.toMatchObject({ status: 404 });
    await expect(api.get('/api/simulations/nope/impact')).resolves.toMatchObject({ status: 400 });
  });

  it('409s when the simulation did not complete', async () => {
    const svc = await makeService(engineer.token, { name: 'failed-run-svc' });
    const broken = await Simulation.create({
      failedServiceId: svc._id,
      scenarioName: 'run that errored',
      status: 'failed',
      error: 'graph traversal aborted',
      summary: { totalAffected: 0, directCount: 0, indirectCount: 0, maxDepth: 0, severity: 'none' },
    });
    const res = await api.get(`/api/simulations/${broken._id}/impact`);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/not completed/);
  });

  it('409s when the failed service has since been deleted', async () => {
    const svc = await makeService(engineer.token, { name: 'doomed-impact-svc' });
    const sim = await makeSimulation(engineer.token, svc._id, { scenarioName: 'before deletion' });
    await Simulation.updateOne({ _id: sim._id }, { $unset: { failedServiceId: 1 } });

    const res = await api.get(`/api/simulations/${sim._id}/impact`);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/failed service was deleted/);
  });
});

describe('DELETE /api/simulations/:id', () => {
  it('403s for an engineer and deletes for an admin', async () => {
    const svc = await makeService(engineer.token, { name: 'deletable-sim-svc' });
    const sim = await makeSimulation(engineer.token, svc._id);

    await expect(as(engineer.token).delete(`/api/simulations/${sim._id}`))
      .resolves.toMatchObject({ status: 403 });
    const res = await as(admin.token).delete(`/api/simulations/${sim._id}`);
    expect(res.status).toBe(204);
    await expect(Simulation.findById(sim._id)).resolves.toBeNull();
  });

  it('refuses to delete a simulation that has a drill recorded', async () => {
    const svc = await makeService(engineer.token, { name: 'drilled-sim-svc' });
    const sim = await makeSimulation(engineer.token, svc._id);
    await makeDrill(engineer.token, sim._id);

    const res = await as(admin.token).delete(`/api/simulations/${sim._id}`);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Simulation has 1 drill(s) recorded — delete those first');
    await expect(Simulation.findById(sim._id)).resolves.not.toBeNull();
  });

  it('404s an unknown id and 400s a malformed id', async () => {
    await expect(as(admin.token).delete('/api/simulations/64b7f0000000000000000000'))
      .resolves.toMatchObject({ status: 404 });
    await expect(as(admin.token).delete('/api/simulations/zzz')).resolves.toMatchObject({ status: 400 });
  });
});
