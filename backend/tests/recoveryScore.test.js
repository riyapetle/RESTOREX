/**
 * tests/recoveryScore.test.js — Recovery Readiness Score rubric (100 pts).
 * Pure-function tests: every point and every deduction must be explainable.
 * Run with: npm test
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  MAX_POINTS, TOTAL_POINTS, SCORE_VERSION, DEP_VERIFICATION_STATUSES,
  objectiveResult, scoreRecoveryReadiness,
} = require('../utils/recoveryScore');

const cat = (r, key) => r.categories.find((c) => c.key === key);

// a drill with every possible piece of evidence recorded
function fullDrill(over = {}) {
  return {
    status: 'completed',
    rto: 60, rpo: 15,
    actualRecoveryTime: 45, estimatedDataLoss: 5,
    checklistSteps: [{ status: 'completed' }, { status: 'completed' }],
    evidence: {
      backupVerification: { restored: true, backupRef: 'snap-2026-12-01', integrityVerified: true },
      dependencyVerifications: [
        { serviceName: 'payments-api', status: 'recovered' },
        { serviceName: 'web-frontend', status: 'recovered' },
      ],
      documentation: { summary: 'DB went down', actionsLog: 'restored snap', lessonsLearned: 'add replica' },
    },
    affectedServices: ['payments-api', 'web-frontend'],
    ...over,
  };
}

test('rubric is exactly the agreed five criteria totalling 100 points', () => {
  assert.deepEqual(MAX_POINTS, {
    backupRestoration: 25, checklistCompletion: 20, dependencyRecovery: 20,
    rtoAchievement: 20, recoveryDocumentation: 15,
  });
  assert.equal(TOTAL_POINTS, 100);
  const r = scoreRecoveryReadiness(fullDrill());
  assert.equal(SCORE_VERSION, r.version);
  assert.deepEqual(r.categories.map((c) => c.maxPoints), [25, 20, 20, 20, 15]);
});

test('full evidence drill scores exactly 100 with RTO and RPO passed', () => {
  const r = scoreRecoveryReadiness(fullDrill());
  assert.equal(r.total, 100);
  assert.equal(cat(r, 'backupRestoration').points, 25);
  assert.equal(cat(r, 'checklistCompletion').points, 20);
  assert.equal(cat(r, 'dependencyRecovery').points, 20);
  assert.equal(cat(r, 'rtoAchievement').points, 20);
  assert.equal(cat(r, 'recoveryDocumentation').points, 15);
  assert.equal(r.rto.result, 'Passed');
  assert.equal(r.rpo.result, 'Passed');
  assert.equal(r.provisional, false);
  assert.equal(r.missingEvidence.length, 0);
});

test('empty drill scores 0 — nothing arbitrary, every point has a reason', () => {
  const r = scoreRecoveryReadiness({ status: 'completed', rto: 60, rpo: 15 });
  assert.equal(r.total, 0);
  for (const c of r.categories) {
    assert.equal(c.points, 0, `${c.key} must be 0 without evidence`);
    assert.ok(c.deducted.length > 0, `${c.key} must explain the deduction`);
  }
  assert.equal(r.rto.result, 'Not recorded');
  assert.equal(r.rpo.result, 'Not recorded');
});

test('total always equals the sum of category points', () => {
  const r = scoreRecoveryReadiness(fullDrill({
    actualRecoveryTime: 90, // fails RTO
    checklistSteps: [{ status: 'completed' }, { status: 'failed' }, { status: 'pending' }],
    evidence: {
      backupVerification: { restored: true, backupRef: 'b1', integrityVerified: false },
      dependencyVerifications: [{ serviceName: 'payments-api', status: 'partial' }],
      documentation: { summary: 'notes' },
    },
  }));
  const sum = r.categories.reduce((s, c) => s + c.points, 0);
  assert.equal(r.total, Math.round(sum * 10) / 10);
  assert.ok(r.total <= 100 && r.total >= 0);
});

test('backup: restore without a backup reference is unproven → only integrity point', () => {
  const r = scoreRecoveryReadiness(fullDrill({
    evidence: { backupVerification: { restored: true, backupRef: '  ', integrityVerified: true } },
  }));
  const c = cat(r, 'backupRestoration');
  assert.equal(c.points, 10); // +10 integrity, -15 restore unproven
  assert.ok(c.deducted.join(' ').includes('no backup/snapshot reference'));
});

test('backup: restored + ref but no integrity check → 15 of 25', () => {
  const r = scoreRecoveryReadiness(fullDrill({
    evidence: { backupVerification: { restored: true, backupRef: 'snap-9', integrityVerified: false } },
  }));
  assert.equal(cat(r, 'backupRestoration').points, 15);
});

test('checklist: proportional credit, failed and pending steps earn nothing', () => {
  const steps = [
    { status: 'completed' }, { status: 'completed' },
    { status: 'failed' }, { status: 'pending' },
  ];
  const r = scoreRecoveryReadiness(fullDrill({ checklistSteps: steps }));
  assert.equal(cat(r, 'checklistCompletion').points, 10); // 20 × 2/4
  const d = cat(r, 'checklistCompletion').deducted.join(' ');
  assert.ok(d.includes('1 step(s) marked failed'));
  assert.ok(d.includes('1 step(s) still pending'));
});

test('checklist: legacy boolean-only steps still count as completed', () => {
  const r = scoreRecoveryReadiness(fullDrill({
    checklistSteps: [{ completed: true }, { completed: false }],
  }));
  assert.equal(cat(r, 'checklistCompletion').points, 10);
});

test('checklist: no steps at all → 0 with explicit reason', () => {
  const r = scoreRecoveryReadiness(fullDrill({ checklistSteps: [] }));
  assert.equal(cat(r, 'checklistCompletion').points, 0);
  assert.ok(cat(r, 'checklistCompletion').deducted[0].includes('no checklist'));
});

test('dependencies: partial verification earns half weight per service', () => {
  const r = scoreRecoveryReadiness(fullDrill({
    evidence: {
      backupVerification: null,
      dependencyVerifications: [
        { serviceName: 'payments-api', status: 'recovered' },
        { serviceName: 'web-frontend', status: 'partial' },
      ],
      documentation: null,
    },
  }));
  assert.equal(cat(r, 'dependencyRecovery').points, 15); // 10 + 5
});

test('dependencies: missing verification for an affected service deducts and names it', () => {
  const r = scoreRecoveryReadiness(fullDrill({
    evidence: { dependencyVerifications: [{ serviceName: 'payments-api', status: 'recovered' }] },
  }));
  const c = cat(r, 'dependencyRecovery');
  assert.equal(c.points, 10);
  assert.ok(c.deducted.join(' ').includes('web-frontend'));
});

test('dependencies: name matching is case-insensitive, extras outside the snapshot ignored', () => {
  const r = scoreRecoveryReadiness(fullDrill({
    evidence: {
      backupVerification: null,
      dependencyVerifications: [
        { serviceName: 'Payments-API', status: 'recovered' },
        { serviceName: 'unrelated-svc', status: 'recovered' }, // not in affectedServices
      ],
      documentation: null,
    },
  }));
  assert.equal(cat(r, 'dependencyRecovery').points, 10); // only payments-api matches
});

test('dependencies: no dependent services in the snapshot → full 20, stated openly', () => {
  const r = scoreRecoveryReadiness(fullDrill({ affectedServices: [] }));
  assert.equal(cat(r, 'dependencyRecovery').points, 20);
  assert.ok(cat(r, 'dependencyRecovery').awarded.join(' ').includes('no dependent services'));
});

test('dependencies: lost simulation snapshot → 0, never full credit by assumption', () => {
  const r = scoreRecoveryReadiness(fullDrill({ affectedServices: null }));
  assert.equal(cat(r, 'dependencyRecovery').points, 0);
  assert.ok(cat(r, 'dependencyRecovery').deducted[0].includes('snapshot'));
});

test('RTO: equal to target still passes and earns the full 20', () => {
  const r = scoreRecoveryReadiness(fullDrill({ actualRecoveryTime: 60 }));
  assert.equal(cat(r, 'rtoAchievement').points, 20);
  assert.equal(r.rto.result, 'Passed');
  assert.equal(r.rto.deltaMinutes, 0);
});

test('RTO: over target → 0 points and Failed verdict with the overrun in minutes', () => {
  const r = scoreRecoveryReadiness(fullDrill({ actualRecoveryTime: 75 }));
  assert.equal(cat(r, 'rtoAchievement').points, 0);
  assert.equal(r.rto.result, 'Failed');
  assert.equal(r.rto.deltaMinutes, 15);
  assert.ok(cat(r, 'rtoAchievement').deducted[0].includes('15 min over'));
});

test('RPO is NOT in the 100 points but still reports Failed separately', () => {
  const r = scoreRecoveryReadiness(fullDrill({ estimatedDataLoss: 200 }));
  assert.equal(r.rpo.result, 'Failed');
  assert.equal(r.rpo.deltaMinutes, 185);
  assert.ok(!r.categories.some((c) => c.key.includes('rpo')));
  assert.equal(r.total, 100); // rubric untouched by RPO
});

test('documentation: one of three fields → 5 points, others listed as missing', () => {
  const r = scoreRecoveryReadiness(fullDrill({
    evidence: { documentation: { summary: 'what happened', actionsLog: '   ', lessonsLearned: '' } },
  }));
  assert.equal(cat(r, 'recoveryDocumentation').points, 5);
  assert.equal(cat(r, 'recoveryDocumentation').deducted.length, 2);
});

test('in-progress drill is provisional: scored from saved evidence, never official', () => {
  const r = scoreRecoveryReadiness(fullDrill({
    status: 'in_progress', actualRecoveryTime: null, estimatedDataLoss: null,
  }));
  assert.equal(r.provisional, true);
  assert.equal(r.drillComplete, false);
  assert.equal(cat(r, 'rtoAchievement').points, 0); // not recorded ≠ invented
  assert.equal(r.rto.result, 'Not recorded');
  assert.ok(r.missingEvidence.includes('drill is not finished (still in_progress)'));
  assert.ok(r.missingEvidence.includes('actual recovery time'));
});

test('failed drill (2×RTO rule upstream) still gets an honest official score', () => {
  const r = scoreRecoveryReadiness(fullDrill({ status: 'failed', actualRecoveryTime: 240 }));
  assert.equal(r.provisional, false);
  assert.equal(r.drillStatus, 'failed');
  assert.equal(cat(r, 'rtoAchievement').points, 0);
  assert.ok(r.total < 100);
});

test('objectiveResult handles missing target or actual as Not recorded', () => {
  assert.deepEqual(objectiveResult(60, null),
    { result: 'Not recorded', targetMinutes: 60, actualMinutes: null, deltaMinutes: null });
  assert.deepEqual(objectiveResult(null, 30),
    { result: 'Not recorded', targetMinutes: null, actualMinutes: 30, deltaMinutes: null });
  assert.equal(objectiveResult(60, 61).result, 'Failed');
});

test('fractional scores round to one decimal and never exceed the max', () => {
  const r = scoreRecoveryReadiness(fullDrill({
    checklistSteps: [{ status: 'completed' }, { status: 'pending' }, { status: 'pending' }],
  }));
  assert.equal(cat(r, 'checklistCompletion').points, 6.7); // 20/3
  assert.ok(r.total <= TOTAL_POINTS);
});

test('statuses exposed for validation match the scoring weights', () => {
  assert.deepEqual([...DEP_VERIFICATION_STATUSES].sort(),
    ['failed', 'not_verified', 'partial', 'recovered']);
});
