/**
 * scripts/smoke-test.mjs — end-to-end check of every API feature.
 * Run with the server + MongoDB up:  node scripts/smoke-test.mjs
 * Uses unique emails/names each run so it never trips unique indexes.
 */
const BASE = process.env.API_URL || 'http://localhost:5000/api';
let token = '';
let passed = 0;
let failed = 0;

async function call(method, path, body, useToken = true) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(useToken && token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, data };
}

function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name} ${detail}`); }
}

const uid = Date.now();

// --- health + auth ------------------------------------------------------
console.log('auth');
let r = await call('GET', '/health', null, false);
check('health ok + db connected', r.status === 200 && r.data.database === 'connected', JSON.stringify(r.data));

r = await call('POST', '/auth/register', { name: 'Test Engineer', email: `eng${uid}@x.com`, password: 'S3cure-Pass-99' }, false);
check('register → 201 + token', r.status === 201 && !!r.data.token);
token = r.data?.token || '';
check('no passwordHash leaked', r.data && !JSON.stringify(r.data).includes('passwordHash'));

r = await call('POST', '/auth/register', { name: 'Dup', email: `eng${uid}@x.com`, password: 'S3cure-Pass-99' }, false);
check('duplicate email → 409', r.status === 409);

r = await call('POST', '/auth/register', { name: 'X', email: 'bad', password: 'short' }, false);
check('bad input → 400 + errors[]', r.status === 400 && !!r.data.details?.errors);

r = await call('POST', '/auth/login', { email: `eng${uid}@x.com`, password: 'Wrong-Pass-00' }, false);
check('wrong password → 401', r.status === 401);

r = await call('GET', '/services', null, false);
check('reads are public', r.status === 200);

// --- services CRUD -------------------------------------------------------
console.log('services');
r = await call('GET', '/services', null, false);
check('list without token still 200? (design: yes)', r.status === 200);

r = await call('POST', '/services', { name: `frontend-${uid}`, type: 'frontend', rto: 15, rpo: 60 });
check('create service → 201', r.status === 201);
const frontend = r.data.service;

r = await call('POST', '/services', { name: `api-${uid}`, type: 'backend', rto: 30, rpo: 30 });
const api = r.data.service;
r = await call('POST', '/services', { name: `db-${uid}`, type: 'database', rto: 120, rpo: 15 });
const db = r.data.service;
r = await call('POST', '/services', { name: `auth-${uid}`, type: 'authentication', rto: 45, rpo: 10 });
const auth = r.data.service;

r = await call('POST', '/services', { name: `dup-${uid}`, type: 'nope', rto: -1 });
check('invalid type/rto → 400', r.status === 400);

r = await call('PATCH', `/services/${api._id}`, { rto: 20, status: 'warning' });
check('patch → 200 applied', r.status === 200 && r.data.service.rto === 20 && r.data.service.status === 'warning');

r = await call('GET', `/services/${api._id}`, null, false);
check('get one shows dependents', r.status === 200);

r = await call('POST', '/auth/register', { name: 'Sneaky', email: `snk${uid}@x.com`, password: 'S3cure-Pass-99', role: 'admin' }, false);
check('cannot self-register as admin', r.status === 201 && r.data.user.role !== 'admin');

r = await call('DELETE', `/services/${auth._id}`);
check('engineer delete → 403 (admin only)', r.status === 403);

// promote a user to admin directly in the DB (there is no "make admin" API on purpose)
{
  const { default: mongoose } = await import('mongoose');
  const { default: bcrypt } = await import('bcryptjs');
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/restorex');
  await mongoose.connection.collection('users').insertOne({
    name: 'Seed Admin', email: `adm${uid}@x.com`, role: 'admin',
    passwordHash: bcrypt.hashSync('S3cure-Pass-99', 10),
  });
  await mongoose.disconnect();
  r = await call('POST', '/auth/login', { email: `adm${uid}@x.com`, password: 'S3cure-Pass-99' }, false);
  check('admin can log in', r.status === 200 && r.data.user.role === 'admin');
  token = r.data.token;
  r = await call('DELETE', `/services/${auth._id}`);
  check('admin delete unreferenced → 204', r.status === 204);
}

// --- dependencies ----------------------------------------------------------
console.log('dependencies');
async function dep(from, to) {
  return call('POST', '/dependencies', { sourceServiceId: from, dependsOnServiceId: to });
}
r = await dep(api._id, db._id);
check('api→db → 201', r.status === 201);
r = await dep(frontend._id, api._id);
const feApi = r.data.dependency;
check('frontend→api → 201', r.status === 201);
r = await dep(api._id, db._id);
check('duplicate edge → 409', r.status === 409);
r = await dep(db._id, db._id);
check('self edge → 409', r.status === 409);
r = await dep(db._id, frontend._id);
check('cycle (db→frontend closes loop) → 409', r.status === 409);
r = await dep(api._id, '000000000000000000000000');
check('unknown target → 404', r.status === 404);
r = await call('DELETE', `/services/${db._id}`);
check('delete referenced service → 409', r.status === 409);

// --- simulation + impact -----------------------------------------------------
console.log('simulations');
r = await call('POST', '/simulations', { failedServiceId: db._id, scenarioName: `DB outage ${uid}` });
check('simulate db failure → 201, 2 affected', r.status === 201 && r.data.simulation.affectedServices.length === 2);
const sim = r.data.simulation;
check('failureType derived from service type + simulated env', sim.failureType === 'database_failure' && sim.environment === 'simulated');
const feHit = sim.affectedServices.find((a) => String(a.serviceId) === String(frontend._id));
check('frontend at depth 2', feHit?.depth === 2);

r = await call('GET', `/simulations/${sim._id}/impact`, null, false);
check('impact totals correct', r.status === 200 && r.data.impact.totalAffected === 2 && r.data.impact.worstCaseRtoMinutes === 120);

r = await call('POST', '/simulations', { failedServiceId: db._id, scenarioName: `DB outage summary ${uid}` });
const imp = r.data?.impact;
check('POST impact: 1 direct (api), 1 indirect (frontend)', r.status === 201
  && imp?.directlyAffected?.length === 1 && imp.directlyAffected[0].name === `api-${uid}`
  && imp?.indirectlyAffected?.length === 1 && imp.indirectlyAffected[0].name === `frontend-${uid}`
  && imp?.failedService?.name === `db-${uid}` && imp?.totalAffected === 2, JSON.stringify(imp));
check('severity "medium" in response + saved in summary', imp?.severity === 'medium'
  && r.data?.simulation?.summary?.severity === 'medium' && r.data.simulation.summary.totalAffected === 2);

r = await call('GET', `/simulations/${sim._id}/impact`, null, false);
check('GET impact exposes direct/indirect/severity', r.status === 200
  && r.data.impact.directCount === 1 && r.data.impact.indirectCount === 1 && r.data.impact.severity === 'medium'
  && r.data.directlyAffected?.[0]?.name === `api-${uid}` && r.data.indirectlyAffected?.[0]?.name === `frontend-${uid}`);

r = await call('POST', '/simulations', { failedServiceId: frontend._id, scenarioName: `frontend outage ${uid}` });
check('leaf failure → 0 affected, severity none', r.status === 201
  && r.data.impact.totalAffected === 0 && r.data.impact.severity === 'none');

r = await call('GET', '/simulations/scenarios', null, false);
check('scenario catalog public: 5 scenarios × 6 steps', r.status === 200 && r.data.scenarios?.length === 5
  && r.data.scenarios.every((s) => s.checklistSteps?.length === 6 && s.label && s.description)
  && /RESTOREX never stops/i.test(r.data.note || ''),
  JSON.stringify(r.data?.scenarios?.length));

r = await call('POST', '/simulations', { failedServiceId: db._id, scenarioName: `DB network partition ${uid}`, failureType: 'network_disruption' });
check('explicit failureType honoured', r.status === 201 && r.data.impact.failureType === 'network_disruption'
  && r.data.impact.scenario.label === 'Network disruption' && r.data.simulation.failureType === 'network_disruption');

r = await call('POST', '/simulations', { failedServiceId: db._id, scenarioName: `bad scenario ${uid}`, failureType: 'meteor_strike' });
check('invalid failureType → 400', r.status === 400);

// --- drill ---------------------------------------------------------------------
console.log('drills');
r = await call('POST', '/drills', { simulationId: sim._id });
check('start drill → 201 in_progress w/ snapshot rto=120', r.status === 201 && r.data.drill.status === 'in_progress' && r.data.drill.rto === 120);
const drill = r.data.drill;
check('drill gets database_failure template checklist (6 steps)', drill.failureType === 'database_failure'
  && drill.checklistSource === 'template' && drill.checklistSteps.length === 6
  && drill.checklistSteps.every((s) => s.status === 'pending' && !s.completed) && drill.environment === 'simulated');

// legacy shape: boolean completed only — must still work
const steps = drill.checklistSteps.map((s, i) => ({ label: s.label, completed: i < 5 }));
r = await call('PATCH', `/drills/${drill._id}/checklist`, { checklistSteps: steps });
check('legacy boolean checklist update stored', r.status === 200
  && r.data.drill.checklistSteps.filter((s) => s.completed).length === 5
  && r.data.drill.checklistSteps.filter((s) => s.status === 'completed').length === 5);

// record what was really verified — score only follows saved evidence
r = await call('PATCH', `/drills/${drill._id}/evidence`, {
  backupVerification: { restored: true, backupRef: `snap-${uid}`, integrityVerified: true },
  dependencyVerifications: [
    { serviceName: `api-${uid}`, status: 'recovered' },
    { serviceName: `frontend-${uid}`, status: 'recovered' },
  ],
  documentation: { summary: 'simulated db outage', actionsLog: 'restored snapshot', lessonsLearned: 'add replica' },
});
check('evidence saved, still provisional (in_progress) → official score null', r.status === 200
  && r.data.drill.readinessScore === null && r.data.score.provisional === true
  && r.data.score.categories.find((c) => c.key === 'backupRestoration').points === 25,
  JSON.stringify(r.data?.score?.total));

r = await call('PATCH', `/drills/${drill._id}/evidence`, {});
check('evidence without any block → 400', r.status === 400);

r = await call('POST', `/drills/${drill._id}/complete`, { actualRecoveryTime: 90, estimatedDataLoss: 10 });
// rubric: backup 25 + checklist 20×5/6=16.7 + deps 20 + RTO 20 (90≤120) + docs 15
const expected = 96.7;
check(`complete → rubric score ${expected}`, r.status === 200 && r.data.drill.readinessScore === expected
  && r.data.drill.status === 'completed', `got ${r.data?.drill?.readinessScore}`);
check('breakdown stored in Mongo w/ RTO + RPO verdicts', r.data?.drill?.scoreBreakdown?.total === expected
  && r.data.drill.scoreBreakdown.rto.result === 'Passed' && r.data.drill.scoreBreakdown.rpo.result === 'Passed'
  && r.data.drill.scoreBreakdown.categories.length === 5, JSON.stringify(r.data?.drill?.scoreBreakdown?.rto));

r = await call('POST', `/drills/${drill._id}/complete`, { actualRecoveryTime: 10, estimatedDataLoss: 1 });
check('re-complete → 409', r.status === 409);

r = await call('GET', `/drills/${drill._id}/score`);
check('score endpoint: 5 categories, reasons, RTO/RPO passed, ≤100', r.status === 200
  && r.data.score.categories.length === 5 && r.data.score.total === expected
  && r.data.score.rto.result === 'Passed' && r.data.score.rpo.result === 'Passed'
  && r.data.score.provisional === false && r.data.score.categories.every((c) => c.awarded.length + c.deducted.length > 0),
  JSON.stringify(r.data?.score?.total));

r = await call('GET', `/drills/${drill._id}/report`);
const rep = r.data?.report;
check('report: marked simulated, service + scenario + objectives met', r.status === 200
  && rep?.environment === 'simulated' && /SIMULATED/.test(rep?.disclaimer || '')
  && rep?.service?.name === `db-${uid}` && rep?.scenario?.failureType === 'database_failure'
  && rep?.checklist?.source === 'template' && rep.checklist.completed === 5 && rep.checklist.failed === 0
  && rep?.recovery?.rto?.within === true && rep?.dataLoss?.rpo?.within === true
  && rep?.verdict === 'OBJECTIVES MET' && rep?.simulation?.totalAffected === 2,
  JSON.stringify(rep?.verdict));
check('report shows RTO/RPO Passed separately + full breakdown',
  rep?.objectives?.rto === 'Passed' && rep?.objectives?.rpo === 'Passed'
  && rep?.readinessScoreBreakdown?.categories?.length === 5 && rep?.readinessScore === expected,
  JSON.stringify(rep?.objectives));

r = await call('GET', '/drills/nonexistent0/report');
check('report of unknown drill → 400 (bad id)', r.status === 400);

// second drill: status-based marking + elapsed-time fallback on completion
r = await call('POST', '/drills', { simulationId: sim._id });
const drill2 = r.data.drill;
const steps2 = drill2.checklistSteps.map((s, i) => ({
  label: s.label, status: i === 0 ? 'completed' : i === 1 ? 'failed' : 'pending',
}));
r = await call('PATCH', `/drills/${drill2._id}/checklist`, { checklistSteps: steps2 });
check('PATCH status form: completed + failed stored', r.status === 200
  && r.data.drill.checklistSteps[0].status === 'completed' && r.data.drill.checklistSteps[0].completed === true
  && r.data.drill.checklistSteps[1].status === 'failed' && r.data.drill.checklistSteps[1].completed === false);

r = await call('POST', `/drills/${drill2._id}/complete`, { estimatedDataLoss: 20 });
const d2 = r.data?.drill;
check('complete w/o actualRecoveryTime → measured elapsed used', r.status === 200
  && typeof d2?.elapsedMinutes === 'number' && d2.elapsedMinutes >= 0 && d2.elapsedMinutes < 5
  && d2.actualRecoveryTime === d2.elapsedMinutes && d2.status === 'completed' && !!d2.completedAt,
  JSON.stringify([d2?.actualRecoveryTime, d2?.elapsedMinutes]));

r = await call('GET', `/drills/${drill2._id}/report`);
const rep2 = r.data?.report;
check('report 2: failed step counted, RPO missed → PARTIAL verdict', r.status === 200
  && rep2?.checklist?.failed === 1 && rep2.checklist.completed === 1 && rep2.checklist.pending === 4
  && rep2?.dataLoss?.rpo?.within === false && rep2.dataLoss.rpo.delta === 5
  && rep2?.recovery?.rto?.within === true && /PARTIAL/.test(rep2?.verdict || ''),
  JSON.stringify([rep2?.checklist, rep2?.verdict]));

r = await call('GET', `/drills/${drill2._id}/report`);
check('report keeps simulated disclaimer for every drill', /no real aws/i.test(r.data.report.disclaimer));

// drill 2 recorded NO evidence → those categories must be 0, not estimated:
// checklist 20×1/6=3.3 + RTO 20 (elapsed < 120) + backup 0 + deps 0 + docs 0
r = await call('GET', `/drills/${drill2._id}/score`);
const sc2 = r.data?.score;
check('no-evidence drill: unproven categories score 0 with reasons, RTO passed, RPO failed',
  r.status === 200 && sc2?.total === 23.3
  && sc2.categories.find((c) => c.key === 'backupRestoration').points === 0
  && sc2.categories.find((c) => c.key === 'dependencyRecovery').points === 0
  && sc2.categories.find((c) => c.key === 'recoveryDocumentation').points === 0
  && sc2.rto.result === 'Passed' && sc2.rpo.result === 'Failed',
  JSON.stringify([sc2?.total, sc2?.rpo?.result]));

// --- analytics -------------------------------------------------------------------
console.log('analytics');
r = await call('GET', '/analytics/overview', null, false);
check('overview has real counts', r.status === 200 && r.data.dependencies.total >= 2 && r.data.simulations.total >= 1 && r.data.drills.avgReadinessScore !== null);
r = await call('GET', '/analytics/readiness', null, false);
check('readiness list returned', r.status === 200 && Array.isArray(r.data.readiness) && r.data.readiness.length > 0);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
