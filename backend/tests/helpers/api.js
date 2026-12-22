/**
 * tests/helpers/api.js — the small amount of ceremony every API spec needs:
 * an app + auth tokens, and factories that build real state through the public
 * API (so the factories themselves stay under test).
 */
const request = require('supertest');
const app = require('../../app');
const User = require('../../models/User');
const { signToken } = require('../../utils/tokens');

const PASSWORD = 'Str0ngPass!23';

let seq = 0;
const nextEmail = () => `user${(seq += 1)}@restorex.test`;

/**
 * Register an account. `role:'admin'` cannot be obtained through the public
 * API on purpose (the API downgrades it), so the helper promotes in the
 * database and re-signs a token — that mirrors how an admin is bootstrapped.
 */
async function makeUser({ role = 'engineer', name = 'Test User' } = {}) {
  const email = nextEmail();
  const created = await request(app).post('/api/auth/register').send({ name, email, password: PASSWORD });
  if (created.status !== 201) throw new Error(`register failed: ${created.status} ${JSON.stringify(created.body)}`);
  let user = created.body.user;
  let token = created.body.token;
  if (role !== user.role) {
    await User.updateOne({ _id: user._id }, { role });
    user = { ...user, role };
    token = signToken({ _id: user._id, role, email: user.email });
  }
  return { ...user, password: PASSWORD, token, raw: created.body };
}

/**
 * Requests sent as a signed-in user: every verb returns a supertest request
 * that already carries `Authorization: Bearer <token>`.
 */
function as(token) {
  const header = `Bearer ${token}`;
  const verb = (method) => (path, ...rest) =>
    request(app)[method](path, ...rest).set('Authorization', header);
  return {
    get: verb('get'),
    post: verb('post'),
    put: verb('put'),
    patch: verb('patch'),
    delete: verb('delete'),
  };
}

const api = request(app);

let svcSeq = 0;
/** POST /api/services with a valid body; unique name by default. */
async function makeService(token, overrides = {}) {
  svcSeq += 1;
  const body = {
    name: `svc-${String(svcSeq).padStart(3, '0')}`,
    type: 'backend',
    status: 'healthy',
    rto: 60,
    rpo: 15,
    description: 'created by the test helper',
    ...overrides,
  };
  const res = await as(token).post('/api/services').send(body);
  if (res.status !== 201) throw new Error(`makeService failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.service;
}

/** POST /api/dependencies. Returns the full response so tests can assert codes. */
function makeDependency(token, sourceServiceId, dependsOnServiceId) {
  return as(token)
    .post('/api/dependencies')
    .send({ sourceServiceId, dependsOnServiceId });
}

let simSeq = 0;
/** POST /api/simulations for a failed service. */
async function makeSimulation(token, failedServiceId, overrides = {}) {
  simSeq += 1;
  const res = await as(token).post('/api/simulations').send({
    failedServiceId,
    scenarioName: `outage-${simSeq}`,
    failureType: 'database_failure',
    ...overrides,
  });
  if (res.status !== 201) throw new Error(`makeSimulation failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.simulation;
}

/** POST /api/drills for a completed simulation. Pass labels to replace the template. */
async function makeDrill(token, simulationId, checklistSteps) {
  const res = await as(token).post('/api/drills').send({ simulationId, checklistSteps });
  if (res.status !== 201) throw new Error(`makeDrill failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.drill;
}

module.exports = { api, as, request, app, makeUser, makeService, makeDependency, makeSimulation, makeDrill, PASSWORD, nextEmail };
