/**
 * tests/api/drills-score.spec.js — the 100-point Recovery Readiness Score as
 * the API reports it: every point must come from evidence actually saved on
 * the drill, missing evidence deducts with a reason, and an unfinished drill
 * is provisional only (never stored as an official readinessScore).
 */
const { startTestDb, stopTestDb, resetDb } = require('../helpers/db');
const {
  api, as, makeUser, makeService, makeDependency, makeSimulation, makeDrill,
} = require('../helpers/api');
const RecoveryDrill = require('../../models/RecoveryDrill');
const Simulation = require('../../models/Simulation');

let engineer;

const STEPS = ['Confirm the snapshot restore', 'Verify health checks pass'];
const points = (score) => Object.fromEntries(score.categories.map((c) => [c.key, c.points]));

/** service → completed simulation → drill (custom 2-step checklist, RTO 60 / RPO 15). */
async function freshDrill(name, extraServices = 0) {
  const svc = await makeService(engineer.token, { name, rto: 60, rpo: 15 });
  const victims = [];
  for (let i = 0; i < extraServices; i += 1) {
    const victim = await makeService(engineer.token, { name: `${name}-victim-${i + 1}` });
    await expect(makeDependency(engineer.token, victim._id, svc._id))
      .resolves.toMatchObject({ status: 201 });
    victims.push(victim);
  }
  const sim = await makeSimulation(engineer.token, svc._id);
  const drill = await makeDrill(engineer.token, sim._id, STEPS);
  return { svc, sim, drill, victims };
}

/**
 * Complete a drill, then read its official score back over GET /:id/score
 * (POST /:id/complete answers with the drill record only).
 */
async function finish(drillId, body) {
  const done = await as(engineer.token).post(`/api/drills/${drillId}/complete`).send(body);
  expect(done.status).toBe(200);
  const scored = await as(engineer.token).get(`/api/drills/${drillId}/score`);
  expect(scored.status).toBe(200);
  return { drill: done.body.drill, score: scored.body.score };
}

async function markAllDone(drill) {
  const res = await as(engineer.token).patch(`/api/drills/${drill._id}/checklist`).send({
    checklistSteps: STEPS.map((label) => ({ label, status: 'completed' })),
  });
  expect(res.status).toBe(200);
}

beforeAll(async () => {
  await startTestDb();
  await resetDb();
  engineer = await makeUser({ role: 'engineer' });
});
afterAll(async () => {
  await stopTestDb();
});

describe('a drill with complete evidence', () => {
  let score, drill;

  beforeAll(async () => {
    const { drill: d } = await freshDrill('perfect-score');
    await markAllDone(d);
    const evidence = await as(engineer.token).patch(`/api/drills/${d._id}/evidence`).send({
      backupVerification: { restored: true, backupRef: 'snap-2026-04-01', integrityVerified: true },
      documentation: {
        summary: 'Outage detected by alert', actionsLog: 'Failover then replay', lessonsLearned: 'Add lag alert',
      },
    });
    expect(evidence.status).toBe(200);
    const done = await finish(d._id, { estimatedDataLoss: 5, actualRecoveryTime: 30 });
    drill = done.drill;
    score = done.score;
  });

  it('rewards all five categories for a full 100', async () => {
    expect(score.version).toBe(2);
    expect(score.maxTotal).toBe(100);
    expect(points(score)).toEqual({
      backupRestoration: 25,
      checklistCompletion: 20,
      dependencyRecovery: 20, // impact analysis found no dependents → documented full credit
      rtoAchievement: 20,
      recoveryDocumentation: 15,
    });
    expect(score.total).toBe(100);
    expect(score.total).toBeCloseTo(score.categories.reduce((s, c) => s + c.points, 0), 5);
    expect(score.drillStatus).toBe('completed');
    expect(score.drillComplete).toBe(true);
    expect(score.provisional).toBe(false);
    expect(score.missingEvidence).toEqual([]);
    expect(drill.readinessScore).toBe(100);
  });

  it('reports RTO and RPO as their own verdicts, with minutes of slack', async () => {
    expect(score.rto).toEqual({ result: 'Passed', targetMinutes: 60, actualMinutes: 30, deltaMinutes: -30 });
    expect(score.rpo).toEqual({ result: 'Passed', targetMinutes: 15, actualMinutes: 5, deltaMinutes: -10 });
  });

  it('states the reason for each awarded category', async () => {
    const backup = score.categories.find((c) => c.key === 'backupRestoration');
    expect(backup.awarded.join('\n')).toMatch(/snap-2026-04-01/);
    expect(backup.deducted).toEqual([]);
    const rto = score.categories.find((c) => c.key === 'rtoAchievement');
    expect(rto.awarded[0]).toMatch(/within the 60 min RTO/);
  });

  it('exposes the same breakdown through GET /:id/score', async () => {
    const res = await as(engineer.token).get(`/api/drills/${drill._id}/score`);
    expect(res.status).toBe(200);
    expect(res.body.drillId).toBe(drill._id);
    expect(res.body.score.total).toBe(100);
    expect(res.body.note).toMatch(/^SIMULATED drill/);
  });

  it('scores exactly at the RTO as achieved', async () => {
    const { drill: d } = await freshDrill('exact-rto');
    const { score: made } = await finish(d._id, { estimatedDataLoss: 0, actualRecoveryTime: 60 });
    expect(made.rto.result).toBe('Passed');
    expect(made.rto.deltaMinutes).toBe(0);
    expect(points(made).rtoAchievement).toBe(20);
  });
});

describe('missing evidence deducts, it never guesses', () => {
  it('gives no backup credit for a restore without a backup reference', async () => {
    const { drill } = await freshDrill('restore-unproven');
    const res = await as(engineer.token).patch(`/api/drills/${drill._id}/evidence`).send({
      backupVerification: { restored: true, integrityVerified: true }, // no backupRef
    });
    expect(res.status).toBe(200);
    const backup = res.body.score.categories.find((c) => c.key === 'backupRestoration');
    expect(backup.points).toBe(10); // +10 integrity only
    expect(backup.deducted.join(' ')).toMatch(/no backup\/snapshot reference/);
    // the backup block exists, so it is not listed as "never recorded" — the
    // missing reference is reported inside the category deduction above
    expect(res.body.score.missingEvidence).not.toContain('backup restoration verification');
  });

  it('gives nothing at all when no evidence was recorded', async () => {
    const { drill } = await freshDrill('zero-evidence');
    const { drill: done, score } = await finish(drill._id, { estimatedDataLoss: 0, actualRecoveryTime: 30 });
    expect(points(score)).toEqual({
      backupRestoration: 0, checklistCompletion: 0, dependencyRecovery: 20,
      rtoAchievement: 20, recoveryDocumentation: 0,
    });
    expect(score.total).toBe(40);
    expect(done.readinessScore).toBe(40);
    // nothing else is missing: no dependents were affected, and both timings were recorded
    expect(score.missingEvidence).toEqual(['backup restoration verification', 'recovery documentation']);
  });

  it('splits the dependency credit by verification outcome', async () => {
    const { drill, victims } = await freshDrill('dep-credit', 2);
    const res = await as(engineer.token).patch(`/api/drills/${drill._id}/evidence`).send({
      dependencyVerifications: [
        { serviceName: victims[0].name, status: 'recovered' },
        { serviceName: victims[1].name.toUpperCase(), status: 'partial' }, // name matched case-insensitively
        { serviceName: 'svc-999-unrelated', status: 'recovered' }, // outside the snapshot → ignored
      ],
    });
    const dep = res.body.score.categories.find((c) => c.key === 'dependencyRecovery');
    expect(dep.points).toBe(15); // 10 × 1.0 + 10 × 0.5
    expect(dep.awarded.join(' ')).toMatch(/partial/);
  });

  it('awards nothing for dependents that were never verified', async () => {
    const { drill, victims } = await freshDrill('dep-unverified', 2);
    const { score } = await finish(drill._id, { estimatedDataLoss: 0, actualRecoveryTime: 10 });
    const dep = score.categories.find((c) => c.key === 'dependencyRecovery');
    expect(dep.points).toBe(0);
    expect(dep.deducted.join(' ')).toMatch(new RegExp(victims[0].name));
    expect(score.missingEvidence).toContain('dependency recovery verifications');
  });

  it('withholds dependency points when the impact snapshot is gone', async () => {
    const { drill, sim } = await freshDrill('no-snapshot');
    await Simulation.deleteOne({ _id: sim._id }); // snapshot unavailable, not "nothing to verify"
    const { score } = await finish(drill._id, { estimatedDataLoss: 0, actualRecoveryTime: 10 });
    const dep = score.categories.find((c) => c.key === 'dependencyRecovery');
    expect(dep.points).toBe(0);
    expect(dep.deducted.join(' ')).toMatch(/no impact-analysis snapshot/);
    expect(score.missingEvidence).toContain('dependency recovery verifications (no impact-analysis snapshot)');
  });

  it('records recovery time over the RTO as a failed RTO objective', async () => {
    const { drill } = await freshDrill('late-recovery');
    const { score } = await finish(drill._id, { estimatedDataLoss: 0, actualRecoveryTime: 90 });
    expect(score.rto).toEqual({ result: 'Failed', targetMinutes: 60, actualMinutes: 90, deltaMinutes: 30 });
    expect(points(score).rtoAchievement).toBe(0);
  });

  it('reports a missed RPO on its own verdict, without touching the 100 points', async () => {
    const { drill } = await freshDrill('missed-rpo');
    const { score } = await finish(drill._id, { estimatedDataLoss: 120, actualRecoveryTime: 20 });
    expect(score.rpo).toEqual({ result: 'Failed', targetMinutes: 15, actualMinutes: 120, deltaMinutes: 105 });
    expect(score.total).toBe(40); // RPO is not one of the five categories
  });
});

describe('an unfinished drill is provisional only', () => {
  it('scores what exists so far but stores no official readinessScore', async () => {
    const { drill } = await freshDrill('provisional-drill');
    await as(engineer.token).patch(`/api/drills/${drill._id}/evidence`).send({
      backupVerification: { restored: true, backupRef: 'snap-partial', integrityVerified: false },
    });

    const res = await as(engineer.token).get(`/api/drills/${drill._id}/score`);
    expect(res.status).toBe(200);
    expect(res.body.score.provisional).toBe(true);
    expect(res.body.score.drillStatus).toBe('in_progress');
    expect(res.body.score.total).toBe(35); // 15 backup + 20 nothing-to-verify + 0 checklist/RTO/docs
    expect(res.body.score.missingEvidence).toEqual([
      'drill is not finished (still in_progress)',
      'actual recovery time',
      'estimated data loss',
      'recovery documentation',
    ]); // no dependency entry: the impact analysis found no dependents to verify
    await expect(RecoveryDrill.findById(drill._id).lean())
      .resolves.toMatchObject({ status: 'in_progress', readinessScore: null });
  });
});

describe('GET /api/drills/:id/score edge cases', () => {
  it('back-fills the stored breakdown for a drill scored before this rubric', async () => {
    const { drill } = await freshDrill('legacy-score');
    await finish(drill._id, { estimatedDataLoss: 0, actualRecoveryTime: 20 });
    await RecoveryDrill.updateOne({ _id: drill._id }, { $unset: { scoreBreakdown: 1, readinessScore: 1 } });

    const res = await as(engineer.token).get(`/api/drills/${drill._id}/score`);
    expect(res.body.score.total).toBe(40);
    const stored = await RecoveryDrill.findById(drill._id).lean();
    expect(stored.readinessScore).toBe(40);
    expect(stored.scoreBreakdown.version).toBe(2);
  });

  it('404s an unknown drill, 400s a malformed id and 401s anonymously', async () => {
    await expect(as(engineer.token).get('/api/drills/64b7f0000000000000000000/score'))
      .resolves.toMatchObject({ status: 404, body: { message: 'Drill not found' } });
    await expect(as(engineer.token).get('/api/drills/nope/score')).resolves.toMatchObject({ status: 400 });
    await expect(api.get('/api/drills/64b7f0000000000000000000/score')).resolves.toMatchObject({ status: 401 });
  });
});
