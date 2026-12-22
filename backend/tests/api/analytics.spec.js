/**
 * tests/api/analytics.spec.js — the dashboard aggregates. Every number here is
 * recomputed from the collections, so the specs build a small world with
 * hand-checked arithmetic (avg RTO 70, avg RPO 17) and assert against it.
 */
const { startTestDb, stopTestDb, resetDb } = require('../helpers/db');
const {
  api, as, makeUser, makeService, makeDependency, makeSimulation, makeDrill,
} = require('../helpers/api');

let engineer;

beforeAll(async () => {
  await startTestDb();
  await resetDb();
  engineer = await makeUser({ role: 'engineer' });
});
afterAll(async () => {
  await stopTestDb();
});

describe('an empty database', () => {
  it('reports zeroes and nulls instead of NaN or an error', async () => {
    const res = await api.get('/api/analytics/overview');
    expect(res.status).toBe(200);
    expect(res.body.services).toEqual({
      total: 0,
      byStatus: {},
      byType: {},
      isolatedCount: 0,
      avgRtoMinutes: null,
      avgRpoMinutes: null,
    });
    expect(res.body.dependencies).toEqual({ total: 0 });
    expect(res.body.simulations).toEqual({ total: 0 });
    expect(res.body.drills).toEqual({
      byStatus: {}, completedWithScore: 0, avgReadinessScore: null,
    });
    expect(new Date(res.body.generatedAt).toString()).not.toBe('Invalid Date');
  });

  it('returns an empty readiness table', async () => {
    const res = await api.get('/api/analytics/readiness');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ count: 0, readiness: [] });
  });
});

describe('the built demo world', () => {
  let core, victim, solo, coreScore;

  beforeAll(async () => {
    //  core ← victim   (one edge, so only core and victim are "linked")
    //  solo            (no edges at all)
    core = await makeService(engineer.token, { name: 'an-core', type: 'backend', status: 'healthy', rto: 60, rpo: 15 });
    victim = await makeService(engineer.token, { name: 'an-victim', type: 'frontend', status: 'warning', rto: 120, rpo: 30 });
    solo = await makeService(engineer.token, { name: 'an-solo', type: 'storage', status: 'failed', rto: 30, rpo: 5 });
    await expect(makeDependency(engineer.token, victim._id, core._id)).resolves.toMatchObject({ status: 201 });

    // a fully evidenced drill on core → exactly 100 points
    const coreSim = await makeSimulation(engineer.token, core._id, { scenarioName: 'core outage' });
    const drill = await makeDrill(engineer.token, coreSim._id);
    const loaded = await as(engineer.token).get(`/api/drills/${drill._id}`);
    await as(engineer.token).patch(`/api/drills/${drill._id}/checklist`).send({
      checklistSteps: loaded.body.drill.checklistSteps.map((s) => ({ label: s.label, status: 'completed' })),
    });
    await as(engineer.token).patch(`/api/drills/${drill._id}/evidence`).send({
      backupVerification: { restored: true, backupRef: 'snap-analytics', integrityVerified: true },
      dependencyVerifications: [{ serviceName: victim.name, status: 'recovered' }],
      documentation: { summary: 'core down', actionsLog: 'restore + verify', lessonsLearned: 'lag alarm' },
    });
    const done = await as(engineer.token).post(`/api/drills/${drill._id}/complete`)
      .send({ estimatedDataLoss: 0, actualRecoveryTime: 30 });
    expect(done.status).toBe(200);
    const scored = await as(engineer.token).get(`/api/drills/${drill._id}/score`);
    coreScore = scored.body.score.total;

    // a second drill, left in progress → counted by status, never in the average
    const soloSim = await makeSimulation(engineer.token, solo._id, { scenarioName: 'bucket unreadable' });
    await makeDrill(engineer.token, soloSim._id);
  });

  it('scores the evidenced drill at a full 100 (sanity check for the maths below)', async () => {
    expect(coreScore).toBe(100);
  });

  it('counts services by status and type, and finds the isolated one', async () => {
    const res = await api.get('/api/analytics/overview');
    expect(res.status).toBe(200);
    expect(res.body.services.total).toBe(3);
    expect(res.body.services.byStatus).toEqual({ healthy: 1, warning: 1, failed: 1 });
    expect(res.body.services.byType).toEqual({ backend: 1, frontend: 1, storage: 1 });
    expect(res.body.services.isolatedCount).toBe(1);
  });

  it('averages RTO and RPO, rounded to whole minutes', async () => {
    const res = await api.get('/api/analytics/overview');
    expect(res.body.services.avgRtoMinutes).toBe(70); // (60 + 120 + 30) ÷ 3
    expect(res.body.services.avgRpoMinutes).toBe(17); // (15 + 30 + 5) ÷ 3 = 16.67
  });

  it('counts dependency edges, simulations and drills by status', async () => {
    const res = await api.get('/api/analytics/overview');
    expect(res.body.dependencies.total).toBe(1);
    expect(res.body.simulations.total).toBe(2);
    expect(res.body.drills.byStatus).toEqual({ completed: 1, in_progress: 1 });
    // an in-progress drill has no official score, so it is not averaged in
    expect(res.body.drills.completedWithScore).toBe(1);
    expect(res.body.drills.avgReadinessScore).toBe(100);
  });

  it('lists every service with its drill history, worst first', async () => {
    const res = await api.get('/api/analytics/readiness');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(3);
    const rows = res.body.readiness;
    // untested services sort with the worst, the scored one comes in last
    expect(rows.map((r) => r.name)).toEqual(['an-victim', 'an-solo', 'an-core']);

    const coreRow = rows.find((r) => r.name === 'an-core');
    expect(coreRow).toMatchObject({
      serviceId: core._id,
      type: 'backend',
      status: 'healthy',
      rto: 60,
      rpo: 15,
      drillsScored: 1,
      avgReadinessScore: 100,
      lastDrillScore: 100,
    });
    expect(new Date(coreRow.lastDrillAt).toString()).not.toBe('Invalid Date');

    const soloRow = rows.find((r) => r.name === 'an-solo');
    expect(soloRow).toMatchObject({
      serviceId: solo._id, drillsScored: 0, avgReadinessScore: null, lastDrillScore: null, lastDrillAt: null,
    });
  });

  it('does not leak a drill scored before its service was renamed into a stale name', async () => {
    await as(engineer.token).patch(`/api/services/${core._id}`).send({ name: 'an-core-renamed' });
    const res = await api.get('/api/analytics/readiness');
    const row = res.body.readiness.find((r) => r.serviceId === core._id);
    expect(row.name).toBe('an-core-renamed');
    expect(row.avgReadinessScore).toBe(100); // history follows the service, not the label
  });
});
