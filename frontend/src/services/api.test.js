/**
 * src/services/api.test.js — the single axios instance every *.service.js uses.
 * The adapter is replaced (no network, no backend needed) so the real request
 * and response interceptors run. What is asserted is the contract the pages
 * rely on: the JWT is attached, every failure arrives as an Error with
 * .status/.message/.fieldErrors, and a 401 wipes the stored session and tells
 * useAuth to fall back to the login screen.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import api, {
  RESTOREX_UNAUTHORIZED_EVENT, readToken, storeSession, readStoredUser, clearSession, request,
} from './api.js';
import { API_BASE_URL, TOKEN_KEY, USER_KEY } from '../utils/constants.js';

/** Play the role of the HTTP layer: hand back what the adapter saw/returned. */
function replyWith(status, data) {
  const seen = [];
  api.defaults.adapter = async (config) => {
    seen.push(config);
    const error = new Error(`Request failed with status code ${status}`);
    error.config = config;
    error.response = { status, data, headers: {}, config };
    throw error;
  };
  return seen;
}

function passThrough(payload = { ok: true }) {
  const seen = [];
  api.defaults.adapter = async (config) => {
    seen.push(config);
    return { data: payload, status: 200, statusText: 'OK', headers: {}, config };
  };
  return seen;
}

const authOf = (config) => {
  const h = config.headers;
  return typeof h.get === 'function' ? h.get('Authorization') : h.Authorization;
};

let unauthorizedEvents;
const countUnauthorized = () => { unauthorizedEvents += 1; };

beforeEach(() => {
  unauthorizedEvents = 0;
  window.addEventListener(RESTOREX_UNAUTHORIZED_EVENT, countUnauthorized);
});
afterEach(() => {
  window.removeEventListener(RESTOREX_UNAUTHORIZED_EVENT, countUnauthorized);
  delete api.defaults.adapter;
});

describe('session storage helpers', () => {
  it('round-trips the token and user, and clears both on sign-out', () => {
    storeSession('jwt-123', { email: 'e@x.com', role: 'engineer' });
    expect(readToken()).toBe('jwt-123');
    expect(readStoredUser()).toEqual({ email: 'e@x.com', role: 'engineer' });
    clearSession();
    expect(readToken()).toBeNull();
    expect(readStoredUser()).toBeNull();
  });

  it('survives a corrupt stored user instead of throwing during boot', () => {
    localStorage.setItem(USER_KEY, '{not json');
    expect(readStoredUser()).toBeNull();
  });
});

describe('the request interceptor', () => {
  it('points at the API base URL and sends no Authorization header when signed out', async () => {
    const seen = passThrough();
    await api.get('/services');
    expect(API_BASE_URL).toBe('http://localhost:5000/api');
    expect(seen[0].baseURL).toBe(API_BASE_URL);
    expect(authOf(seen[0])).toBeFalsy();
  });

  it('attaches the stored JWT as a bearer token', async () => {
    const seen = passThrough();
    localStorage.setItem(TOKEN_KEY, 'jwt-abc');
    await api.get('/drills');
    expect(authOf(seen[0])).toBe('Bearer jwt-abc');
  });

  it('request() unwraps the axios envelope to the API body', async () => {
    passThrough({ services: [], total: 0 });
    await expect(request(api.get('/services'))).resolves.toEqual({ services: [], total: 0 });
  });
});

describe('the response interceptor normalises failures', () => {
  it('maps express-validator output to per-field messages for forms', async () => {
    replyWith(400, {
      message: 'Validation failed',
      details: { errors: [{ field: 'rto', message: 'RTO must be between 0 and 10080' }] },
    });
    const err = await api.post('/services', {}).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.status).toBe(400);
    expect(err.message).toBe('Validation failed');
    expect(err.fieldErrors).toEqual({ rto: 'RTO must be between 0 and 10080' });
  });

  it('keeps the backend message verbatim for a 409 conflict', async () => {
    replyWith(409, { message: 'Dependency already exists' });
    const err = await api.post('/dependencies', {}).catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.message).toBe('Dependency already exists');
    expect(err.fieldErrors).toEqual({});
  });

  it('explains a 403 in role terms and a dead backend in connection terms', async () => {
    replyWith(403, { message: 'Forbidden' });
    await expect(api.post('/services', {})).rejects.toThrow('Forbidden');

    api.defaults.adapter = async (config) => {
      const err = new Error('Network Error');
      err.config = config;
      throw err; // no response at all
    };
    const offline = await api.get('/services').catch((e) => e);
    expect(offline.status).toBe(0);
    expect(offline.message).toBe('Cannot reach the RESTOREX API. Is the backend running on port 5000?');
  });

  it('on a 401 clears the session and fires the unauthorized event once', async () => {
    storeSession('jwt-expired', { email: 'e@x.com', role: 'viewer' });
    replyWith(401, { message: 'Not authorized, token failed' });
    const err = await api.get('/drills').catch((e) => e);
    expect(err.status).toBe(401);
    expect(err.message).toBe('Not authorized, token failed');
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(unauthorizedEvents).toBe(1);
  });

  it('does not fire the event when the caller opts out with skipAuthEvent', async () => {
    storeSession('jwt-maybe', { email: 'e@x.com', role: 'viewer' });
    replyWith(401, { message: 'Not authorized, token failed' });
    await api.get('/auth/me', { skipAuthEvent: true }).catch(() => {});
    expect(unauthorizedEvents).toBe(0);
    expect(localStorage.getItem(TOKEN_KEY)).toBe('jwt-maybe');
  });
});
