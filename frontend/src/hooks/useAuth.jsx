/**
 * hooks/useAuth.jsx — the session.
 *
 * The backend guards every write and every /drills route with a JWT, so the
 * app needs a signed-in account. The token lives in localStorage under
 * `restorex.token`; services/api.js attaches it and clears the session on a
 * 401, which this provider listens for so the UI falls back to /login.
 *
 * On boot a stored token is validated with GET /auth/me — a token for a
 * deleted user is dropped rather than left to fail on the first write.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as authService from '../services/auth.service.js';
import {
  RESTOREX_UNAUTHORIZED_EVENT,
  readToken,
  readStoredUser,
  storeSession,
  clearSession,
} from '../services/api.js';
import { CAN_WRITE, CAN_DELETE } from '../utils/constants.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // start from storage so a reload does not flash the login screen
  const [user, setUser] = useState(() => readStoredUser());
  const [loading, setLoading] = useState(() => Boolean(readToken()));

  useEffect(() => {
    let alive = true;
    if (!readToken()) {
      setLoading(false);
      return undefined;
    }
    authService.fetchMe()
      .then(({ user: current }) => {
        if (!alive) return;
        setUser(current);
        storeSession(readToken(), current);
      })
      .catch(() => {
        if (!alive) return;
        clearSession();
        setUser(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener(RESTOREX_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(RESTOREX_UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const signIn = useCallback(async (credentials) => {
    const { user: signedIn, token } = await authService.login(credentials);
    storeSession(token, signedIn);
    setUser(signedIn);
    return signedIn;
  }, []);

  const signUp = useCallback(async (account) => {
    const { user: created, token } = await authService.register(account);
    storeSession(token, created);
    setUser(created);
    return created;
  }, []);

  const signOut = useCallback(() => {
    clearSession();
    setUser(null);
  }, []);

  const value = useMemo(() => {
    const role = user?.role || '';
    const isAuthenticated = Boolean(user);
    return {
      user,
      role,
      isAuthenticated,
      loading,
      // a viewer sees read-only screens: write controls are hidden, not disabled
      canWrite: CAN_WRITE.includes(role),
      canDelete: CAN_DELETE.includes(role),
      signIn,
      signUp,
      signOut,
    };
  }, [user, loading, signIn, signUp, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
