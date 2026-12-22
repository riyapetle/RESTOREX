/**
 * components/Sidebar.jsx — primary navigation. Fixed 240px rail from 1024px
 * upwards; below that the same list slides in as a drawer opened by the
 * hamburger in the topbar (see MainLayout). Links marked `needsAuth` are hidden
 * for signed-out visitors, and the drill/report links appear the moment the
 * session is restored, so the menu never offers a route that will bounce.
 */
import { NavLink } from 'react-router-dom';
import { ShieldHalf, X } from 'lucide-react';
import { APP_NAME, APP_TAGLINE, NAV_LINKS, SIMULATED_NOTE } from '../utils/constants.js';
import { useAuth } from '../hooks/useAuth.jsx';
import StatusBadge from './StatusBadge.jsx';

function listClass({ isActive }) {
  return [
    'flex items-center gap-2.5 rounded-[var(--radius-btn)] px-3 py-2.5 text-sm font-semibold transition-colors',
    isActive
      ? 'bg-brand/15 text-fog shadow-[inset_0_0_0_1px_var(--color-brand)]'
      : 'text-muted hover:bg-elevated hover:text-fog',
  ].join(' ');
}

export default function Sidebar({ open, onClose, health }) {
  const { isAuthenticated } = useAuth();
  const links = NAV_LINKS.filter((l) => !l.needsAuth || isAuthenticated);

  const apiUp = Boolean(health);
  const dbUp = health?.database === 'connected';

  const body = (
    <div className="flex h-full flex-col gap-1 px-[var(--s2)] py-[var(--s3)]">
      <div className="flex items-center gap-2 px-2 pb-[var(--s3)]">
        <ShieldHalf aria-hidden="true" size={22} className="shrink-0 text-accent" />
        <div className="min-w-0">
          <p className="truncate text-base font-extrabold tracking-wide text-fog">{APP_NAME}</p>
          <p className="truncate text-[0.65rem] uppercase tracking-[0.14em] text-faint">{APP_TAGLINE}</p>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-icon ml-auto lg:hidden"
          onClick={onClose}
          aria-label="Close navigation"
        >
          <X aria-hidden="true" size={16} />
        </button>
      </div>

      <nav aria-label="Main">
        <ul className="flex flex-col gap-1">
          {links.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink to={to} end={end} className={listClass} onClick={onClose}>
                <Icon aria-hidden="true" size={16} className="shrink-0" />
                <span className="min-w-0 truncate">{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-auto flex flex-col gap-2 border-t border-line pt-[var(--s2)]">
        <StatusBadge
          size="sm"
          dot
          tone={apiUp ? (dbUp ? 'ok' : 'warn') : 'fail'}
          label={apiUp ? (dbUp ? 'API + database online' : 'API up · database down') : 'API offline'}
        />
        <p className="text-[0.62rem] leading-snug text-faint">{SIMULATED_NOTE}</p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="no-print fixed inset-y-0 left-0 z-20 hidden w-[240px] border-r border-line bg-surface/70 backdrop-blur lg:block">
        {body}
      </aside>

      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Close navigation" className="absolute inset-0 bg-ink/80" onClick={onClose} />
          <aside
            className="animate-fade absolute inset-y-0 left-0 w-[260px] border-r border-line bg-surface"
            style={{ boxShadow: 'var(--shadow-pop)' }}
          >
            {body}
          </aside>
        </div>
      )}
    </>
  );
}
