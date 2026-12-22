/**
 * components/StatCard.jsx — one KPI tile. `value` is always a number or string
 * read from the API; while loading it shows a skeleton, and a null value shows
 * the "—" placeholder rather than a made-up 0.
 */
import { Loader2 } from 'lucide-react';
import StatusBadge from './StatusBadge.jsx';

const TONE_TEXT = {
  ok: 'text-ok',
  warn: 'text-warn',
  fail: 'text-fail',
  crit: 'text-crit',
  info: 'text-fog',
  brand: 'text-brand',
};

const ICON_TONE = {
  ok: 'bg-ok/12 text-ok',
  warn: 'bg-warn/12 text-warn',
  fail: 'bg-fail/12 text-fail',
  crit: 'bg-crit/14 text-crit',
  info: 'bg-brand/12 text-brand',
  brand: 'bg-brand/12 text-brand',
};

export default function StatCard({
  label,
  value,
  unit,
  hint,
  icon: Icon,
  tone = 'info',
  badge,
  loading = false,
}) {
  const textTone = TONE_TEXT[tone] || TONE_TEXT.info;

  return (
    <div className="card card-accent flex min-w-0 flex-col gap-3 p-[var(--s3)]">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[0.7rem] font-bold uppercase tracking-[0.08em] text-faint">{label}</p>
        {Icon && (
          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${ICON_TONE[tone] || ICON_TONE.info}`}>
            <Icon aria-hidden="true" size={16} strokeWidth={2.1} />
          </span>
        )}
      </div>

      <div className="flex items-baseline gap-1.5">
        {loading ? (
          <span className="skeleton block h-8 w-24" />
        ) : (
          <span className={`text-[1.85rem] font-extrabold leading-none tabular-nums ${textTone}`}>
            {value ?? '—'}
          </span>
        )}
        {unit && !loading && <span className="text-xs font-semibold text-muted">{unit}</span>}
      </div>

      <div className="flex min-h-[1.25rem] flex-wrap items-center gap-2">
        {badge && !loading && <StatusBadge size="sm" {...badge} />}
        {hint && <p className="min-w-0 text-xs leading-snug text-muted">{hint}</p>}
      </div>
    </div>
  );
}

/** Inline spinner + label, for buttons and small in-place waits. */
export function InlineBusy({ label = 'Loading…' }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted">
      <Loader2 aria-hidden="true" size={14} className="animate-spin" />
      {label}
    </span>
  );
}
