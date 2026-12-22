/**
 * services/auth.service.js — /api/auth.
 * A 401 from login is the user's mistake, not an expired session, so those
 * calls set skipAuthEvent and keep any session already in storage.
 */
import api, { request } from './api.js';

export function login(credentials) {
  return request(api.post('/auth/login', credentials, { skipAuthEvent: true }));
}

export function register(account) {
  return request(api.post('/auth/register', account, { skipAuthEvent: true }));
}

/** GET /auth/me → { user } — used to validate a stored token on boot. */
export function fetchMe() {
  return request(api.get('/auth/me'));
}
