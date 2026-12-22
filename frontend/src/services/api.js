/**
 * services/api.js — the ONE axios instance in the app.
 *
 * Responsibilities kept here so no feature module repeats them:
 *  - base URL + timeout (VITE_API_URL)
 *  - attach `Authorization: Bearer <jwt>` from localStorage on every request
 *  - normalise every failure into an Error carrying:
 *        .status  HTTP status (0 = network/backend down)
 *        .details validation errors from middleware/validate.js
 *                 → [{ field, message }]
 *        .fieldErrors  the same list keyed by field, for forms
 *  - a 401 on a guarded call clears the stored session and fires
 *    RESTOREX_UNAUTHORIZED_EVENT, which hooks/useAuth.jsx listens for so the
 *    app can show the login screen.
 *
 * Pages never import axios — they import the *.service.js modules.
 */
import axios from 'axios';
import { API_BASE_URL, TOKEN_KEY, USER_KEY } from '../utils/constants.js';

export const RESTOREX_UNAUTHORIZED_EVENT = 'restorex:unauthorized';

/* ---- token storage (single place, safe when storage is blocked) ---------- */
export function readToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null; // private mode / storage disabled → stay signed out
  }
}

export function storeSession(token, user) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user ?? null));
  } catch {
    /* ignore: session then lives only for this page load */
  }
}

export function readStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    /* ignore */
  }
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = readToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status ?? 0;
    const payload = error.response?.data;
    const fieldErrors = Array.isArray(payload?.details?.errors)
      ? payload.details.errors
      : Array.isArray(payload?.errors)
        ? payload.errors
        : [];

    let message = payload?.message;
    if (!message) {
      if (status === 0) {
        message = 'Cannot reach the RESTOREX API. Is the backend running on port 5000?';
      } else if (status === 401) {
        message = 'Your session has expired. Please sign in again.';
      } else if (status === 403) {
        message = 'Your account role is not allowed to do that.';
      } else if (fieldErrors.length) {
        message = fieldErrors[0].message;
      } else {
        message = error.message || 'Request failed.';
      }
    }

    if (status === 401 && !error.config?.skipAuthEvent) {
      clearSession();
      window.dispatchEvent(new CustomEvent(RESTOREX_UNAUTHORIZED_EVENT));
    }

    const normalised = new Error(message);
    normalised.status = status;
    normalised.details = payload?.details;
    normalised.fieldErrors = Object.fromEntries(
      fieldErrors.map((e) => [e.field || e.path || 'form', e.message]),
    );
    return Promise.reject(normalised);
  },
);

/** Unwrap the axios envelope so callers get the API's own response body. */
export async function request(promise) {
  const res = await promise;
  return res.data;
}

export default api;
