/**
 * pages/NotFound.jsx — unknown frontend route. Offers the real pages instead of
 * a dead end (all six exist; nothing is "coming in a later phase").
 */
import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { NAV_LINKS } from '../utils/constants.js';

export default function NotFound() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-[var(--s3)] py-[var(--s5)] text-center">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-brand/10 text-brand">
        <Compass aria-hidden="true" size={26} />
      </span>
      <div className="flex flex-col gap-2">
        <p className="text-[0.7rem] font-bold uppercase tracking-[0.16em] text-faint">Error 404</p>
        <h1 className="text-2xl font-extrabold text-fog sm:text-[1.7rem]">This route does not exist</h1>
        <p className="max-w-md text-sm leading-relaxed text-muted">
          The address you followed is not one of RESTOREX&apos;s screens. Pick where you
          want to go — everything below reads live data from the API.
        </p>
      </div>

      <nav aria-label="Jump to a page" className="flex flex-wrap justify-center gap-2">
        {NAV_LINKS.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} className="btn btn-ghost btn-sm">
            <Icon aria-hidden="true" size={14} /> {label}
          </Link>
        ))}
      </nav>

      <Link to="/" className="btn btn-primary">Back to Dashboard</Link>
    </div>
  );
}
