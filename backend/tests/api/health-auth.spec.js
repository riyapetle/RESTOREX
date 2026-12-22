/**
 * tests/api/health-auth.spec.js — service health, HTTP plumbing, and the
 * auth endpoints (register / login / me) including MongoDB persistence of
 * credentials.
 */
const { startTestDb, stopTestDb, resetDb, rawFind } = require('../helpers/db');
const { api, as, makeUser, PASSWORD } = require('../helpers/api');
const User = require('../../models/User');

beforeAll(async () => {
  await startTestDb();
  await resetDb();
});
afterAll(async () => {
  await stopTestDb();
});

describe('GET /api/health', () => {
  it('reports ok and a connected database', async () => {
    const res = await api.get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });
});

describe('HTTP plumbing', () => {
  it('404s an unknown route as JSON', async () => {
    const res = await api.get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Route not found: GET /api/does-not-exist');
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });

  it('400s a malformed JSON body instead of hanging or crashing', async () => {
    const res = await api
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "a@b.com",');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Request body is not valid JSON');
  });

  it('does not leak stack traces in error responses', async () => {
    const res = await api.get('/api/does-not-exist');
    expect(res.body.stack).toBeUndefined();
  });
});

describe('POST /api/auth/register', () => {
  it('creates an account and returns a token, never the password hash', async () => {
    const res = await api.post('/api/auth/register').send({
      name: 'Asha Engineer',
      email: 'Asha@Example.COM',
      password: PASSWORD,
    });
    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user.role).toBe('engineer');
    expect(res.body.user.email).toBe('asha@example.com');
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.user.password).toBeUndefined();
  });

  it('persists the account in MongoDB with a bcrypt hash, not plain text', async () => {
    const docs = await rawFind('users', { email: 'asha@example.com' });
    expect(docs).toHaveLength(1);
    expect(docs[0].passwordHash).toMatch(/^\$2[aby]?\$/);
    expect(docs[0].passwordHash).not.toContain(PASSWORD);
  });

  it('rejects a duplicate email with 409', async () => {
    const res = await api.post('/api/auth/register').send({
      name: 'Asha Clone',
      email: 'asha@example.com',
      password: PASSWORD,
    });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('An account with this email already exists');
  });

  it.each([
    ['short password', { name: 'Valid Name', email: 'p1@x.io', password: 'short' }],
    ['not an email', { name: 'Valid Name', email: 'not-an-email', password: PASSWORD }],
    ['missing name', { email: 'p2@x.io', password: PASSWORD }],
    ['1-char name', { name: 'A', email: 'p3@x.io', password: PASSWORD }],
    ['missing password', { name: 'Valid Name', email: 'p4@x.io' }],
  ])('rejects %s with 400 + field details', async (_label, body) => {
    const res = await api.post('/api/auth/register').send(body);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
    expect(Array.isArray(res.body.details.errors)).toBe(true);
    expect(res.body.details.errors.length).toBeGreaterThan(0);
  });

  it('downgrades a self-registered admin request to engineer', async () => {
    const res = await api.post('/api/auth/register').send({
      name: 'Wannabe Admin',
      email: 'sneaky@x.io',
      password: PASSWORD,
      role: 'admin',
    });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('engineer');
    await expect(User.findOne({ email: 'sneaky@x.io' })).resolves.toMatchObject({ role: 'engineer' });
  });
});

describe('POST /api/auth/login', () => {
  it('accepts the right password and issues a token', async () => {
    const res = await api.post('/api/auth/login').send({ email: 'asha@example.com', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
  });

  it('accepts the email in any case', async () => {
    const res = await api.post('/api/auth/login').send({ email: 'ASHA@Example.com', password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it('rejects the wrong password with 401 and a generic message', async () => {
    const res = await api.post('/api/auth/login').send({ email: 'asha@example.com', password: 'WrongPass!99' });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password');
  });

  it('uses the same 401 for an unknown email, so accounts cannot be enumerated', async () => {
    const res = await api.post('/api/auth/login').send({ email: 'ghost@x.io', password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password');
  });
});

describe('GET /api/auth/me', () => {
  it('returns the signed-in user for a valid token', async () => {
    const user = await makeUser();
    const res = await as(user.token).get('/api/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(user.email);
  });

  it('401s when no token is sent', async () => {
    const res = await api.get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('401s for a tampered token', async () => {
    const user = await makeUser();
    const res = await as(`${user.token}tampered`).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Token is invalid or has expired');
  });
});
