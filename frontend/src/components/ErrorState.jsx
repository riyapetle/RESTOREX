/**
 * components/ErrorState.jsx — failure message with a Retry button.
 * `message` comes from the api layer, which already turns a 401/403/backend
 * down into a plain-English sentence. `onRetry` is optional; without it the
 * caller is showing an error inside a panel that re-renders on its own.
 */
import { AlertTriangle, RotateCw } from 'lucide-react';

export default function ErrorState({ message, onRetry, tone = 'fail', compact = false }) {
  const critical = tone === 'fail';
  return (
    <div
      role="alert"
      className={`flex flex-col items-start gap-3 rounded-xl border p-[var(--s2)] ${
        critical ? 'border-fail/35 bg-fail/8' : 'border-warn/35 bg-warn/8'
      } ${compact ? '' : 'sm:flex-row sm:items-center sm:justify-between'}`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertTriangle
          aria-hidden="true"
          size={17}
          className={`mt-0.5 shrink-0 ${critical ? 'text-fail' : 'text-warn'}`}
        />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-fog">
            {critical ? 'Could not load this data' : 'Heads up'}
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={onRetry}>
          <RotateCw aria-hidden="true" size={13} />
          Retry
        </button>
      )}
    </div>
  );
}
