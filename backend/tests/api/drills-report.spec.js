/**
 * tests/api/drills-report.spec.js — GET /api/drills/:id/report. The report is
 * the printable record of a finished drill: it must keep saying the outage was
 * simulated, must recompute its score from saved data (never a stale number),
 * and must refuse an unfinished drill.
 */
const { startTestDb, stopTestDb, resetDb } = require('../helpers/db');
const { api, as, makeUser, makeService, makeSimulation, makeDrill } = require('../helpers/api');
const Simulation = require('../../models/Simulation');

let engineer, viewer;

const STEPS = ['Confirm the snapshot restore', 'Verify health checks pass'];

/** service → completed simulation → drill (custom checklist, RTO 60 / RPO 15). */
async function readyDrill(name) {
  const svc = await makeService(engineer.token, { name, rto: 60, rpo: 15 });
  const sim = await makeSimulation(engineer.token, svc._id, { scenarioName: `${name} outage` });
  const drill = await makeDrill(engineer.token, sim._id, STEPS);
  return { svc, sim, drill };
}

async function complete(drillId, body) {
  const res = await as(engineer.token).post(`/api/drills/${drillId}/complete`).send(body);
  expect(res.status).toBe(200);
  return res.body.drill;
}

async function report(drillId) {
  const res = await as(engineer.token).get(`/api/drills/${drillId}/report`);
  expect(res.status).toBe(200);
  return res.body.report;
}

beforeAll(async () => {
  await startTestDb();
  await resetDb();
  engineer = await makeUser({ role: 'engineer' });
  viewer = await makeUser({ role: 'viewer' });
});
afterAll(async () => {
  await stopTestDb();
});

describe('GET /api/drills/:id/report', () => {
  it('409s while the drill is still in progress', async () => {
    const { drill } = await readyDrill('report-in-progress');
    const res = await as(engineer.token).get(`/api/drills/${drill._id}/report`);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Drill is still in progress — complete it to generate the report');
  });

  it('writes a MET report from the saved drill, restating the simulated disclaimer', async () => {
    const { svc, sim, drill } = await readyDrill('report-met');
    await as(engineer.token).patch(`/api/drills/${drill._id}/checklist`).send({
      checklistSteps: STEPS.map((label) => ({ label, status: 'completed' })),
    });
    await as(engineer.token).patch(`/api/drills/${drill._id}/evidence`).send({
      backupVerification: { restored: true, backupRef: 'snap-report', integrityVerified: true },
      documentation: { summary: 'alert fired', actionsLog: 'restored', lessonsLearned: 'lag alert' },
    });
    const done = await complete(drill._id, { estimatedDataLoss: 5, actualRecoveryTime: 30 });
    const rep = await report(drill._id);

    expect(rep.title).toBe('Recovery drill report — report-met · Database failure');
    expect(rep.environment).toBe('simulated');
    expect(rep.disclaimer).toMatch(/No real AWS or production infrastructure was stopped/);
    expect(rep.drillId).toBe(drill._id);
    expect(rep.status).toBe('completed');
    expect(rep.verdict).toBe('OBJECTIVES MET');
    expect(rep.objectives).toEqual({ rto: 'Passed', rpo: 'Passed' });

    // the printed score is recomputed from saved data, not a cached field
    expect(rep.readinessScore).toBe(rep.readinessScoreBreakdown.total);
    expect(rep.readinessScore).toBe(100);
    expect(rep.readinessScore).toBe(done.readinessScore);

    expect(rep.service).toEqual({ id: svc._id, name: 'report-met', type: 'backend' });
    expect(rep.scenario).toEqual({ failureType: 'database_failure', label: 'Database failure' });
    expect(rep.simulation).toEqual({
      id: sim._id, scenarioName: 'report-met outage', totalAffected: 0, severity: 'none',
    });

    expect(rep.checklist).toEqual({
      source: 'custom',
      total: 2,
      completed: 2,
      failed: 0,
      pending: 0,
      steps: STEPS.map((label) => ({ label, status: 'completed' })),
    });

    expect(rep.recovery.rto).toEqual({ target: 60, actual: 30, within: true, delta: -30 });
    expect(rep.recovery.rtoMinutes).toBe(60);
    expect(rep.recovery.actualRecoveryTimeMinutes).toBe(30);
    expect(rep.recovery.completedAt).toBeTruthy();
    expect(rep.dataLoss.rpo).toEqual({ target: 15, actual: 5, within: true, delta: -10 });
    expect(rep.dataLoss.simulatedDataLossMinutes).toBe(5);
  });

  it('marks a drill failed by the 2×RTO rule as OBJECTIVES MISSED', async () => {
    const { drill } = await readyDrill('report-missed');
    const done = await complete(drill._id, { estimatedDataLoss: 0, actualRecoveryTime: 121 });
    const rep = await report(drill._id);
    expect(done.status).toBe('failed');
    expect(rep.status).toBe('failed');
    expect(rep.verdict).toBe('OBJECTIVES MISSED');
    expect(rep.objectives.rto).toBe('Failed');
    expect(rep.recovery.rto).toEqual({ target: 60, actual: 121, within: false, delta: 61 });
  });

  it('calls a completed drill that only missed RPO PARTIAL — REVIEW NEEDED', async () => {
    const { drill } = await readyDrill('report-partial');
    const done = await complete(drill._id, { estimatedDataLoss: 20, actualRecoveryTime: 30 });
    const rep = await report(drill._id);
    expect(done.status).toBe('completed');
    expect(rep.verdict).toBe('PARTIAL — REVIEW NEEDED');
    expect(rep.objectives).toEqual({ rto: 'Passed', rpo: 'Failed' });
    expect(rep.dataLoss.rpo).toEqual({ target: 15, actual: 20, within: false, delta: 5 });
  });

  it('still reports a drill whose simulation was deleted, without inventing a service', async () => {
    const { drill, sim } = await readyDrill('report-orphan');
    await complete(drill._id, { estimatedDataLoss: 0, actualRecoveryTime: 10 });
    await Simulation.deleteOne({ _id: sim._id });
    const rep = await report(drill._id);
    expect(rep.title).toBe('Recovery drill report — deleted service · Database failure');
    expect(rep.service).toBeNull();
    expect(rep.simulation).toBeNull();
    expect(rep.scenario.label).toBe('Database failure');
  });

  it('404s an unknown drill, 400s a malformed id, 401s anonymously and 403s a viewer', async () => {
    await expect(as(engineer.token).get('/api/drills/64b7f0000000000000000000/report'))
      .resolves.toMatchObject({ status: 404, body: { message: 'Drill not found' } });
    await expect(as(engineer.token).get('/api/drills/nope/report')).resolves.toMatchObject({ status: 400 });
    await expect(api.get('/api/drills/64b7f0000000000000000000/report')).resolves.toMatchObject({ status: 401 });
    await expect(as(viewer.token).get('/api/drills/64b7f0000000000000000000/report'))
      .resolves.toMatchObject({ status: 403 });
  });
});
