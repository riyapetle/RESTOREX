/**
 * components/Navbar.jsx — sticky topbar. Holds the mobile menu trigger, the
 * current section name, the live API/database pill (fetched once in
 * MainLayout/useHealth so pages don't each poll) and the account menu. Page
 * titles themselves belong to PageHeader inside each page.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, LogOut, Menu, ShieldHalf, UserRound } from 'lucide-react';
import { APP_NAME, NAV_LINKS } from '../utils/constants.js';
import { useAuth } from '../hooks/useAuth.jsx';
import StatusBadge from './StatusBadge.jsx';

function initialsOf(user) {
  const source = user?.name || user?.email || 'RX';
  const parts = String(source).replace(/@.*$/, '').split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || 'R') + (parts[1]?.[0] || '')).toUpperCase();
}

export default function Navbar({ health, onMenu }) {
  const { user, role, isAuthenticated, signOut } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (event) => {
      if (!menuRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const current =
    NAV_LINKS.filter((l) => (l.end ? pathname === l.to : pathname.startsWith(l.to))).at(-1)?.label ||
    APP_NAME;

  const apiUp = Boolean(health);
  const dbUp = health?.database === 'connected';

  return (
    <header className="no-print sticky top-0 z-30 border-b border-line bg-ink/85 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] items-center gap-2 px-[var(--s3)] py-[var(--s2)]">
        <button type="button" className="btn btn-ghost btn-icon lg:hidden" onClick={onMenu} aria-label="Open navigation">
          <Menu aria-hidden="true" size={18} />
        </button>

        <Link to="/" className="flex items-center gap-2 lg:hidden" aria-label={`${APP_NAME} home`}>
          <ShieldHalf aria-hidden="true" size={18} className="text-accent" />
        </Link>

        <h1 className="min-w-0 truncate text-sm font-bold text-fog">{current}</h1>

        <div className="ml-auto flex items-center gap-2">
          <span className="hidden sm:inline-flex">
            <StatusBadge
              size="sm"
              dot
              tone={apiUp ? (dbUp ? 'ok' : 'warn') : 'fail'}
              label={apiUp ? (dbUp ? 'API + DB' : 'API up · DB down') : 'API offline'}
            />
          </span>

          {isAuthenticated ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                className="btn btn-ghost"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((o) => !o)}
              >
                <span className="grid h-6 w-6 place-items-center rounded-full bg-brand/25 text-[0.65rem] font-extrabold text-fog">
                  {initialsOf(user)}
                </span>
                <span className="hidden max-w-[9rem] truncate sm:inline">{user?.name || user?.email}</span>
                <ChevronDown aria-hidden="true" size={14} />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="animate-fade absolute right-0 top-[calc(100%+8px)] w-60 rounded-[var(--radius-card)] border border-line bg-elevated p-1"
                  style={{ boxShadow: 'var(--shadow-pop)' }}
                >
                  <div className="flex items-start gap-2 border-b border-line px-3 py-2.5">
                    <UserRound aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-faint" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-fog">{user?.name || 'Account'}</p>
                      <p className="truncate text-[0.7rem] text-muted">{user?.email}</p>
                      <p className="mt-1">
                        <StatusBadge size="sm" tone="info" label={`${role || 'viewer'} access`} />
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full items-center gap-2 rounded-[var(--radius-btn)] px-3 py-2 text-left text-xs font-semibold text-fail transition-colors hover:bg-fail/10"
                    onClick={() => {
                      setMenuOpen(false);
                      signOut();
                    }}
                  >
                    <LogOut aria-hidden="true" size={14} />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link to="/login" className="btn btn-primary btn-sm">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
