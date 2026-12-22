/**
 * layouts/MainLayout.jsx — the app shell every page renders inside:
 * the 240px navigation rail (a drawer under 1024px), the sticky topbar, a
 * width-constrained content area via <Outlet />, and a slim footer.
 * Health is polled once here and handed to the chrome so pages never each
 * poll /health themselves.
 */
import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from '../components/Sidebar.jsx';
import Navbar from '../components/Navbar.jsx';
import { useHealth } from '../hooks/useHealth.js';
import { APP_NAME, APP_TAGLINE } from '../utils/constants.js';

export default function MainLayout() {
  const { health } = useHealth();
  const [navOpen, setNavOpen] = useState(false);

  return (
    <div className="min-h-screen">
      <Sidebar open={navOpen} onClose={() => setNavOpen(false)} health={health} />

      <div className="flex min-h-screen flex-col lg:pl-[240px]">
        <Navbar health={health} onMenu={() => setNavOpen(true)} />

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-[var(--s3)] py-[var(--s4)]">
          <Outlet context={{ health }} />
        </main>

        <footer className="no-print border-t border-line px-[var(--s3)] py-[var(--s2)] text-center text-[0.7rem] leading-snug text-faint">
          {APP_NAME} · {APP_TAGLINE} — all failures, timings and scores are simulations.
        </footer>
      </div>
    </div>
  );
}
