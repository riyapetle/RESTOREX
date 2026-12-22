/**
 * tests/api/drills.spec.js — recovery drill lifecycle: start from a completed
 * simulation, edit the checklist, record evidence, complete the drill.
 * The 100-point Readiness Score itself is exercised in drills-score.spec.js.
 */
const { startTestDb, stopTestDb, resetDb } = require('../helpers/db');
const { api, as, makeUser, makeService, makeDependency, makeSimulation, makeDrill } = require('../helpers/api');
const RecoveryDrill = require('../../models/RecoveryDrill');
const Simulation = require('../../models/Simulation');

let engineer, admin, viewer;

/**
 * A fresh service → completed simulation, ready to be drilled. Pass a name for
 * a readable assertion, or none and the helper's unique counter is used.
 */
async function readyState(overrides = {}) {
  const svc = await makeService(engineer.token, { rto: 60, rpo: 15, ...overrides });
  const sim = await makeSimulation(engineer.token, svc._id);
  return { svc, sim };
}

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

describe('POST /api/drills', () => {
  it('starts a drill from a completed simulation with the scenario template', async () => {
    const { svc, sim } = await readyState({ name: 'tpl-drill-svc', type: 'database' });
    const res = await as(engineer.token).post('/api/drills').send({ simulationId: sim._id });

    expect(res.status).toBe(201);
    const drill = res.body.drill;
    expect(drill.simulationId).toBe(sim._id);
    expect(drill.failureType).toBe('database_failure');
    expect(drill.checklistSource).toBe('template');
    expect(drill.status).toBe('in_progress');
    expect(drill.readinessScore).toBeNull();
    expect(drill.checklistSteps).toHaveLength(6);
    expect(drill.checklistSteps[0].label).toBe('Detect and confirm the database outage');
    expect(drill.checklistSteps.every((s) => s.status === 'pending' && s.completed === false)).toBe(true);
    // RTO / RPO are snapshotted from the service at drill start
    expect(drill).toMatchObject({ rto: 60, rpo: 15 });
    expect(new Date(drill.startedAt).toString()).not.toBe('Invalid Date');

    const doc = await RecoveryDrill.findById(drill._id).lean();
    expect(doc.simulationId.toString()).toBe(sim._id);
    expect(svc.name).toBe('tpl-drill-svc');
  });

  it('keeps the RTO/RPO snapshot when the service objective changes later', async () => {
    const { svc, sim } = await readyState({ name: 'snap-drill-svc' });
    const drill = await makeDrill(engineer.token, sim._id);
    await as(engineer.token).patch(`/api/services/${svc._id}`).send({ rto: 720, rpo: 480 });
    await expect(RecoveryDrill.findById(drill._id).lean()).resolves.toMatchObject({ rto: 60, rpo: 15 });
  });

  it('accepts a custom checklist instead of the template', async () => {
    const { sim } = await readyState({ name: 'custom-drill-svc' });
    const res = await as(engineer.token).post('/api/drills').send({
      simulationId: sim._id,
      checklistSteps: ['Confirm the failover replica', 'Replay the write-ahead log'],
    });
    expect(res.status).toBe(201);
    expect(res.body.drill.checklistSource).toBe('custom');
    expect(res.body.drill.checklistSteps.map((s) => s.label))
      .toEqual(['Confirm the failover replica', 'Replay the write-ahead log']);
  });

  it('404s an unknown simulation and 400s a malformed id', async () => {
    await expect(as(engineer.token).post('/api/drills').send({ simulationId: '64b7f0000000000000000000' }))
      .resolves.toMatchObject({ status: 404, body: { message: 'Simulation not found' } });
    await expect(as(engineer.token).post('/api/drills').send({ simulationId: 'banana' }))
      .resolves.toMatchObject({ status: 400 });
  });

  it('refuses to drill a simulation that did not complete', async () => {
    const { svc } = await readyState({ name: 'unfinished-sim-svc' });
    const broken = await Simulation.create({
      failedServiceId: svc._id,
      scenarioName: 'never finished',
      failureType: 'network_disruption',
      status: 'failed',
      error: 'aborted',
      summary: { totalAffected: 0, directCount: 0, indirectCount: 0, maxDepth: 0, severity: 'none' },
    });
    const res = await as(engineer.token).post('/api/drills').send({ simulationId: broken._id });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Only completed simulations can be drilled');
  });

  it('refuses to drill when the failed service has been deleted', async () => {
    const { svc, sim } = await readyState({ name: 'deleted-svc-sim' });
    await as(admin.token).delete(`/api/services/${svc._id}`);
    const res = await as(engineer.token).post('/api/drills').send({ simulationId: sim._id });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/failed service was deleted/);
  });

  it.each([
    ['a non-string checklist step', ['ok step', 42]],
    ['a too-short step label', ['ab']],
    ['more than 30 steps', Array.from({ length: 31 }, (_, i) => `step number ${i + 1}`)],
  ])('rejects %s with 400', async (_label, checklistSteps) => {
    const { sim } = await readyState();
    const res = await as(engineer.token).post('/api/drills').send({ simulationId: sim._id, checklistSteps });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
  });

  it('401s anonymously and 403s a viewer', async () => {
    await expect(api.post('/api/drills').send({ simulationId: '64b7f0000000000000000000' }))
      .resolves.toMatchObject({ status: 401 });
    await expect(as(viewer.token).post('/api/drills').send({ simulationId: '64b7f0000000000000000000' }))
      .resolves.toMatchObject({ status: 403 });
  });
});

describe('PATCH /api/drills/:id/checklist', () => {
  it('marks steps by status and keeps the legacy boolean in sync', async () => {
    const { sim } = await readyState({ name: 'checklist-svc' });
    const drill = await makeDrill(engineer.token, sim._id);

    const res = await as(engineer.token).patch(`/api/drills/${drill._id}/checklist`).send({
      checklistSteps: [
        { label: 'Detect and confirm the database outage', status: 'completed' },
        { label: 'Notify on-call DB owner and stakeholders', completed: true },
        { label: 'Promote replica or provision replacement instance', status: 'failed' },
        { label: 'Restore data from latest snapshot / backup' , status: 'pending' },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.drill.checklistSteps.map((s) => [s.status, s.completed])).toEqual([
      ['completed', true], ['completed', true], ['failed', false], ['pending', false],
    ]);
    // the array replaces the checklist entirely
    expect(res.body.drill.checklistSteps).toHaveLength(4);
  });

  it('400s a step with neither status nor completed flag', async () => {
    const { sim } = await readyState({ name: 'flagless-step-svc' });
    const drill = await makeDrill(engineer.token, sim._id);
    const res = await as(engineer.token).patch(`/api/drills/${drill._id}/checklist`)
      .send({ checklistSteps: [{ label: 'A step nobody scored' }] });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Step "A step nobody scored" needs a status or completed flag');
  });

  it('400s an unknown step status and a too-short label', async () => {
    const { sim } = await readyState({ name: 'bad-step-svc' });
    const drill = await makeDrill(engineer.token, sim._id);
    await expect(as(engineer.token).patch(`/api/drills/${drill._id}/checklist`)
      .send({ checklistSteps: [{ label: 'Half done step', status: 'mostly' }] }))
      .resolves.toMatchObject({ status: 400 });
    await expect(as(engineer.token).patch(`/api/drills/${drill._id}/checklist`)
      .send({ checklistSteps: [{ label: 'ab', status: 'completed' }] }))
      .resolves.toMatchObject({ status: 400 });
  });

  it('404s an unknown drill and 400s a malformed id', async () => {
    await expect(as(engineer.token).patch('/api/drills/64b7f0000000000000000000/checklist')
      .send({ checklistSteps: [{ label: 'Any step', status: 'completed' }] }))
      .resolves.toMatchObject({ status: 404, body: { message: 'Drill not found' } });
    await expect(as(engineer.token).patch('/api/drills/nope/checklist')
      .send({ checklistSteps: [{ label: 'Any step', status: 'completed' }] }))
      .resolves.toMatchObject({ status: 400 });
  });
});

describe('PATCH /api/drills/:id/evidence', () => {
  it('400s when no evidence field at all is supplied', async () => {
    const { sim } = await readyState({ name: 'empty-evidence-svc' });
    const drill = await makeDrill(engineer.token, sim._id);
    const res = await as(engineer.token).patch(`/api/drills/${drill._id}/evidence`).send({ note: 'nothing usable' });
    expect(res.status).toBe(400);
    expect(res.body.message)
      .toBe('Provide at least one of: backupVerification, dependencyVerifications, documentation');
  });

  it('stores a backup restore with its proof and scores it provisionally', async () => {
    const { sim } = await readyState({ name: 'backup-evidence-svc' });
    const drill = await makeDrill(engineer.token, sim._id);

    const res = await as(engineer.token).patch(`/api/drills/${drill._id}/evidence`).send({
      backupVerification: { restored: true, backupRef: 'snap-2026-04-01', integrityVerified: true },
    });
    expect(res.status).toBe(200);
    expect(res.body.drill.recoveryEvidence.backupVerification).toMatchObject({
      restored: true, backupRef: 'snap-2026-04-01', integrityVerified: true,
    });
    expect(res.body.score.categories[0]).toMatchObject({ key: 'backupRestoration', points: 25 });
    // still in progress → provisional only, never an official score
    expect(res.body.score.provisional).toBe(true);
    expect(res.body.drill.readinessScore).toBeNull();
  });

  it('replaces the dependency verification list instead of appending', async () => {
    const { sim } = await readyState({ name: 'dep-evidence-svc' });
    const drill = await makeDrill(engineer.token, sim._id);
    const url = `/api/drills/${drill._id}/evidence`;

    await as(engineer.token).patch(url).send({
      dependencyVerifications: [
        { serviceName: 'orders-api', status: 'recovered' },
        { serviceName: 'billing-api', status: 'partial', note: 'queue backlog' },
      ],
    });
    const res = await as(engineer.token).patch(url).send({
      dependencyVerifications: [{ serviceName: 'orders-api', status: 'failed', note: 'still down' }],
    });
    expect(res.body.drill.recoveryEvidence.dependencyVerifications).toEqual([
      { serviceName: 'orders-api', status: 'failed', note: 'still down' },
    ]);
  });

  it('merges documentation fields instead of blanking the ones not sent', async () => {
    const { sim } = await readyState({ name: 'doc-evidence-svc' });
    const drill = await makeDrill(engineer.token, sim._id);
    const url = `/api/drills/${drill._id}/evidence`;

    await as(engineer.token).patch(url).send({ documentation: { summary: 'Restored at 03:10 UTC' } });
    const res = await as(engineer.token).patch(url)
      .send({ documentation: { lessonsLearned: 'Replica lag was the root cause' } });
    expect(res.body.drill.recoveryEvidence.documentation).toMatchObject({
      summary: 'Restored at 03:10 UTC',
      lessonsLearned: 'Replica lag was the root cause',
      actionsLog: '',
    });
  });

  it('is allowed after the drill finished and refreshes the official score', async () => {
    const { sim } = await readyState({ name: 'late-evidence-svc' });
    const drill = await makeDrill(engineer.token, sim._id);
    const first = await as(engineer.token).post(`/api/drills/${drill._id}/complete`)
      .send({ estimatedDataLoss: 0, actualRecoveryTime: 20 });
    expect(first.status).toBe(200);
    const before = first.body.drill.readinessScore;

    const res = await as(engineer.token).patch(`/api/drills/${drill._id}/evidence`).send({
      documentation: { summary: 'Written up afterwards', actionsLog: 'Failover + replay', lessonsLearned: 'Add lag alert' },
    });
    expect(res.status).toBe(200);
    expect(res.body.score.provisional).toBe(false);
    expect(res.body.drill.readinessScore).toBe(before + 15);
  });

  it('400s an unknown verification status and a missing service name', async () => {
    const { sim } = await readyState({ name: 'bad-dep-evidence-svc' });
    const drill = await makeDrill(engineer.token, sim._id);
    const url = `/api/drills/${drill._id}/evidence`;
    await expect(as(engineer.token).patch(url)
      .send({ dependencyVerifications: [{ serviceName: 'a-svc', status: 'hopefully' }] }))
      .resolves.toMatchObject({ status: 400 });
    await expect(as(engineer.token).patch(url)
      .send({ dependencyVerifications: [{ status: 'recovered' }] }))
      .resolves.toMatchObject({ status: 400 });
  });

  it('404s an unknown drill', async () => {
    await expect(as(engineer.token).patch('/api/drills/64b7f0000000000000000000/evidence')
      .send({ documentation: { summary: 'nowhere' } }))
      .resolves.toMatchObject({ status: 404, body: { message: 'Drill not found' } });
  });
});

describe('POST /api/drills/:id/complete', () => {
  it('completes with the measured duration when no recovery time is passed', async () => {
    const { sim } = await readyState({ name: 'complete-default-svc' });
    const drill = await makeDrill(engineer.token, sim._id);

    const res = await as(engineer.token).post(`/api/drills/${drill._id}/complete`).send({ estimatedDataLoss: 5 });
    expect(res.status).toBe(200);
    const done = res.body.drill;
    expect(done.status).toBe('completed');
    expect(done.estimatedDataLoss).toBe(5);
    expect(done.elapsedMinutes).toBeGreaterThanOrEqual(0);
    expect(done.actualRecoveryTime).toBe(done.elapsedMinutes);
    expect(done.completedAt).toBeTruthy();
    expect(typeof done.readinessScore).toBe('number');
    expect(done.readinessScore).toBeLessThanOrEqual(100);
  });

  it('requires estimatedDataLoss and keeps it inside 0–43200 minutes', async () => {
    const { sim } = await readyState({ name: 'complete-validation-svc' });
    const drill = await makeDrill(engineer.token, sim._id);
    const url = `/api/drills/${drill._id}/complete`;

    const missing = await as(engineer.token).post(url).send({ actualRecoveryTime: 10 });
    expect(missing.status).toBe(400);
    expect(missing.body.details.errors.some((e) => e.field === 'estimatedDataLoss')).toBe(true);

    for (const bad of [-1, 43201]) {
      await expect(as(engineer.token).post(url).send({ estimatedDataLoss: bad }))
        .resolves.toMatchObject({ status: 400 });
    }
    await expect(as(engineer.token).post(url).send({ estimatedDataLoss: 0, actualRecoveryTime: 43201 }))
      .resolves.toMatchObject({ status: 400 });
  });

  it('marks a drill that needed more than double the RTO as failed', async () => {
    const { sim } = await readyState({ name: 'overtime-drill-svc' });
    const drill = await makeDrill(engineer.token, sim._id);
    const res = await as(engineer.token).post(`/api/drills/${drill._id}/complete`)
      .send({ estimatedDataLoss: 30, actualRecoveryTime: 121 }); // rto 60 → 121 > 120
    expect(res.body.drill.status).toBe('failed');
    expect(res.body.drill.readinessScore).toBeLessThan(100);
  });

  it('treats exactly double the RTO as still completed', async () => {
    const { sim } = await readyState({ name: 'double-rto-drill-svc' });
    const drill = await makeDrill(engineer.token, sim._id);
    const res = await as(engineer.token).post(`/api/drills/${drill._id}/complete`)
      .send({ estimatedDataLoss: 30, actualRecoveryTime: 120 });
    expect(res.body.drill.status).toBe('completed');
  });

  it('409s a second completion and freezes the checklist against edits', async () => {
    const { sim } = await readyState({ name: 'twice-complete-svc' });
    const drill = await makeDrill(engineer.token, sim._id);
    await as(engineer.token).post(`/api/drills/${drill._id}/complete`).send({ estimatedDataLoss: 0 });

    const again = await as(engineer.token).post(`/api/drills/${drill._id}/complete`).send({ estimatedDataLoss: 0 });
    expect(again.status).toBe(409);
    expect(again.body.message).toBe('Drill is already "completed"');

    const checklist = await as(engineer.token).patch(`/api/drills/${drill._id}/checklist`)
      .send({ checklistSteps: [{ label: 'Rewritten after the fact', status: 'completed' }] });
    expect(checklist.status).toBe(409);
    expect(checklist.body.message).toBe('Cannot edit checklist of a "completed" drill');
  });

  it('404s an unknown drill and 400s a malformed id', async () => {
    await expect(as(engineer.token).post('/api/drills/64b7f0000000000000000000/complete')
      .send({ estimatedDataLoss: 0 })).resolves.toMatchObject({ status: 404 });
    await expect(as(engineer.token).post('/api/drills/nope/complete')
      .send({ estimatedDataLoss: 0 })).resolves.toMatchObject({ status: 400 });
  });
});

describe('GET /api/drills and GET /api/drills/:id', () => {
  let done, open;

  beforeAll(async () => {
    const first = await readyState({ name: 'listed-drill-svc' });
    done = await makeDrill(engineer.token, first.sim._id);
    await as(engineer.token).post(`/api/drills/${done._id}/complete`)
      .send({ estimatedDataLoss: 10, actualRecoveryTime: 25 });
    const second = await readyState({ name: 'open-drill-svc' });
    open = await makeDrill(engineer.token, second.sim._id);
  });

  it('lists drills with their scenario and service names', async () => {
    const res = await as(engineer.token).get('/api/drills');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(res.body.drills.length);
    expect(res.body.count).toBeGreaterThanOrEqual(2);

    const mine = res.body.drills.find((d) => d._id === done._id);
    expect(mine.simulationId).toMatchObject({
      scenarioName: expect.any(String),
      failedServiceId: { name: 'listed-drill-svc' },
    });
    // newest start first (ties allowed)
    const times = res.body.drills.map((d) => new Date(d.startedAt).getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it('filters by status', async () => {
    const openOnly = await as(engineer.token).get('/api/drills?status=in_progress');
    expect(openOnly.status).toBe(200);
    expect(openOnly.body.drills.every((d) => d.status === 'in_progress')).toBe(true);
    expect(openOnly.body.drills.map((d) => d._id)).toContain(open._id);

    const doneOnly = await as(engineer.token).get('/api/drills?status=completed');
    expect(doneOnly.body.drills.map((d) => d._id)).toContain(done._id);

    const none = await as(engineer.token).get('/api/drills?status=aborted');
    expect(none.status).toBe(400);
    expect(none.body.message).toBe('Validation failed');
  });

  it('fetches one drill and 404s / 400s on bad ids', async () => {
    const res = await as(engineer.token).get(`/api/drills/${open._id}`);
    expect(res.status).toBe(200);
    expect(res.body.drill.simulationId._id).toBe(open.simulationId);
    await expect(as(engineer.token).get('/api/drills/64b7f0000000000000000000'))
      .resolves.toMatchObject({ status: 404, body: { message: 'Drill not found' } });
    await expect(as(engineer.token).get('/api/drills/nope')).resolves.toMatchObject({ status: 400 });
  });

  it('401s anonymous access to the drill list', async () => {
    await expect(api.get('/api/drills')).resolves.toMatchObject({ status: 401 });
    await expect(as(viewer.token).get('/api/drills')).resolves.toMatchObject({ status: 403 });
  });
});

describe('DELETE /api/drills/:id', () => {
  it('403s an engineer, deletes for an admin and frees the simulation', async () => {
    const { sim } = await readyState({ name: 'deletable-drill-svc' });
    const drill = await makeDrill(engineer.token, sim._id);

    await expect(as(engineer.token).delete(`/api/drills/${drill._id}`))
      .resolves.toMatchObject({ status: 403 });
    await expect(as(admin.token).delete(`/api/drills/${drill._id}`)).resolves.toMatchObject({ status: 204 });
    await expect(RecoveryDrill.findById(drill._id)).resolves.toBeNull();

    // with its only drill gone the simulation can now be deleted
    await expect(as(admin.token).delete(`/api/simulations/${sim._id}`))
      .resolves.toMatchObject({ status: 204 });
  });

  it('404s an unknown drill and 400s a malformed id', async () => {
    await expect(as(admin.token).delete('/api/drills/64b7f0000000000000000000'))
      .resolves.toMatchObject({ status: 404, body: { message: 'Drill not found' } });
    await expect(as(admin.token).delete('/api/drills/nope')).resolves.toMatchObject({ status: 400 });
  });
});
