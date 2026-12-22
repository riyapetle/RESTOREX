/**
 * src/hooks/useAuth.test.jsx — the session, including what survives a page
 * refresh. The token is the only thing kept in localStorage, so these tests
 * check that a stored token is re-validated with GET /auth/me (a token for a
 * deleted user must not survive), that the role read back decides what the UI
 * offers, and that a 401 from any call drops the session app-wide.
 * auth.service.js is mocked; services/api.js is the real storage layer.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './useAuth.jsx';
import RequireAuth from '../components/RequireAuth.jsx';
import * as authService from '../services/auth.service.js';
import { RESTOREX_UNAUTHORIZED_EVENT, storeSession } from '../services/api.js';
import { TOKEN_KEY, USER_KEY } from '../utils/constants.js';

// automocked: every export becomes a vi.fn(), so no request leaves the test
vi.mock('../services/auth.service.js');

const ENGINEER = { _id: 'u1', name: 'Riya', email: 'riya@example.test', role: 'engineer' };

function Probe() {
  const { isAuthenticated, role, loading, canWrite, canDelete } = useAuth();
  return (
    <p data-testid="probe">
      {JSON.stringify({ isAuthenticated, role, loading, canWrite, canDelete })}
    </p>
  );
}

function Actions() {
  const { signIn, signOut } = useAuth();
  return (
    <>
      <button type="button" onClick={() => signIn({ email: 'riya@example.test', password: 'hunter2' })}>Sign in</button>
      <button type="button" onClick={signOut}>Sign out</button>
      <Probe />
    </>
  );
}

const probe = () => JSON.parse(screen.getByTestId('probe').textContent);

// prints where the guard wanted to send us, so the redirect can be asserted
function LoginPage() {
  const { state } = useLocation();
  return <p>Sign in · from {state?.from || 'nowhere'}</p>;
}

const renderProbe = (pre = '/drills') => render(
  <MemoryRouter initialEntries={[pre]}>
    <AuthProvider>
      <Routes>
        <Route path="/drills" element={<RequireAuth><p>Drill board</p></RequireAuth>} />
        <Route path="/login" element={<LoginPage />} />
      </Routes>
    </AuthProvider>
  </MemoryRouter>,
);

const settle = async () => { await act(async () => { await null; }); };

describe('useAuth — the session', () => {
  beforeEach(() => {
    localStorage.clear();
    authService.fetchMe.mockReset();
    authService.login.mockReset();
  });

  afterEach(() => { localStorage.clear(); });

  it('starts signed out, and never calls /auth/me without a token', async () => {
    render(<AuthProvider><Probe /></AuthProvider>);
    await settle();
    expect(probe()).toMatchObject({ isAuthenticated: false, role: '', loading: false });
    expect(authService.fetchMe).not.toHaveBeenCalled();
  });

  it('re-validates a stored token on load and keeps the role the API confirms', async () => {
    storeSession('jwt-stored', { ...ENGINEER, role: 'viewer' }); // stale copy in storage
    authService.fetchMe.mockResolvedValue({ user: ENGINEER });
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(probe().role).toBe('engineer'));
    expect(probe()).toMatchObject({ isAuthenticated: true, canWrite: true, canDelete: false, loading: false });
    // the refreshed user is written back, so the next reload starts from it
    expect(JSON.parse(localStorage.getItem(USER_KEY)).role).toBe('engineer');
  });

  it('drops a token the API refuses, instead of leaving a broken session', async () => {
    storeSession('jwt-dead', ENGINEER);
    authService.fetchMe.mockRejectedValue(Object.assign(new Error('Session expired'), { status: 401 }));
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(probe().isAuthenticated).toBe(false));
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(USER_KEY)).toBeNull();
    expect(probe().loading).toBe(false);
  });

  it('says it is checking the session instead of flashing the login screen', async () => {
    let release;
    storeSession('jwt-slow', ENGINEER);
    authService.fetchMe.mockReturnValue(new Promise((res) => { release = res; }));
    renderProbe();
    expect(await screen.findByText('Checking your session…')).toBeInTheDocument();
    await act(async () => { release({ user: ENGINEER }); await null; });
    expect(await screen.findByText('Drill board')).toBeInTheDocument();
  });

  it('grades what each role is allowed to change', async () => {
    for (const [role, canWrite, canDelete] of [['admin', true, true], ['engineer', true, false], ['viewer', false, false]]) {
      localStorage.clear();
      storeSession('jwt', { ...ENGINEER, role });
      authService.fetchMe.mockResolvedValue({ user: { ...ENGINEER, role } });
      const { unmount } = render(<AuthProvider><Probe /></AuthProvider>);
      await waitFor(() => expect(probe().role).toBe(role));
      expect(probe()).toMatchObject({ isAuthenticated: true, canWrite, canDelete });
      unmount();
    }
  });

  it('signs the whole app out when any call comes back 401', async () => {
    storeSession('jwt', ENGINEER);
    authService.fetchMe.mockResolvedValue({ user: ENGINEER });
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(probe().isAuthenticated).toBe(true));
    act(() => { window.dispatchEvent(new Event(RESTOREX_UNAUTHORIZED_EVENT)); });
    expect(probe().isAuthenticated).toBe(false);
  });

  it('keeps a signed-in account across a reload, and clears it on sign out', async () => {
    authService.login.mockResolvedValue({ user: ENGINEER, token: 'jwt-new' });
    render(<AuthProvider><Actions /></AuthProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(probe().isAuthenticated).toBe(true));
    expect(localStorage.getItem(TOKEN_KEY)).toBe('jwt-new');
    expect(JSON.parse(localStorage.getItem(USER_KEY)).email).toBe('riya@example.test');

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(probe().isAuthenticated).toBe(false);
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('sends an anonymous visitor to the login page, remembering where they wanted to go', async () => {
    renderProbe('/drills?tab=open');
    await settle();
    expect(await screen.findByText(/Sign in · from \/drills\?tab=open/)).toBeInTheDocument();
  });

  it('lets a signed-in engineer into a guarded page', async () => {
    storeSession('jwt', ENGINEER);
    authService.fetchMe.mockResolvedValue({ user: ENGINEER });
    renderProbe();
    expect(await screen.findByText('Drill board')).toBeInTheDocument();
  });

  it('refuses to be used outside the provider', () => {
    const noise = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow(/AuthProvider/);
    noise.mockRestore();
  });
});
