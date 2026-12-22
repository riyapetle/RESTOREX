/**
 * components/ScoreBreakdown.jsx — the transparent Recovery Readiness Score.
 * Renders the `scoreBreakdown` / `score` object the API returns
 * (utils/recoveryScore.js, SCORE_VERSION 2): one bar per category with the
 * points awarded, plus the plain-English reasons behind every point and every
 * deduction, and RTO + RPO shown as separate Passed/Failed verdicts (they are
 * deliberately not blended into the total).
 */
import { Check, Minus, TriangleAlert } from 'lucide-react';
import StatusBadge from './StatusBadge.jsx';
import { OBJECTIVE_TONES, SCORE_RUBRIC } from '../utils/constants.js';
import { formatScore } from '../utils/format.js';

function Bar({ points, max }) {
  const pct = max > 0 ? Math.min(100, (points / max) * 100) : 0;
  const tone = points >= max ? 'bg-ok' : points > 0 ? 'bg-warn' : 'bg-fail';
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
      <div className={`h-full rounded-full transition-[width] duration-500 ${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export default function ScoreBreakdown({ breakdown, compact = false }) {
  if (!breakdown) return null;
  const categories = breakdown.categories || [];
  const provisional = breakdown.provisional;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-muted">
          <span className="text-[1.35rem] font-extrabold tabular-nums text-fog">
            {formatScore(breakdown.total)}
          </span>
          <span className="ml-1">/ {breakdown.maxTotal ?? 100}</span>
        </p>
        {provisional && (
          <StatusBadge tone="warn" size="sm" label="Provisional — drill still running" />
        )}
      </div>

      <ul className="flex flex-col gap-2.5">
        {categories.map((cat) => (
          <li key={cat.key} className="rounded-lg border border-line/70 bg-ink/40 p-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs font-semibold text-fog">{cat.label}</p>
              <p className="shrink-0 text-xs font-bold tabular-nums text-muted">
                {formatScore(cat.points)} / {cat.maxPoints}
              </p>
            </div>
            <div className="mt-1.5">
              <Bar points={cat.points ?? 0} max={cat.maxPoints ?? 0} />
            </div>
            {!compact && (
              <ul className="mt-2 flex flex-col gap-1">
                {(cat.awarded || []).map((reason, i) => (
                  <li key={`a${i}`} className="flex items-start gap-1.5 text-[0.7rem] leading-snug text-ok">
                    <Check aria-hidden="true" size={11} className="mt-[3px] shrink-0" />
                    <span className="min-w-0">{reason}</span>
                  </li>
                ))}
                {(cat.deducted || []).map((reason, i) => (
                  <li key={`d${i}`} className="flex items-start gap-1.5 text-[0.7rem] leading-snug text-muted">
                    <Minus aria-hidden="true" size={11} className="mt-[3px] shrink-0" />
                    <span className="min-w-0">{reason}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-2">
        {['rto', 'rpo'].map((key) => {
          const obj = breakdown[key];
          if (!obj) return null;
          return (
            <div key={key} className="flex items-center gap-1.5">
              <span className="text-[0.7rem] font-bold uppercase tracking-wider text-faint">
                {key.toUpperCase()}
              </span>
              <StatusBadge size="sm" tone={OBJECTIVE_TONES[obj.result] || 'info'} label={obj.result} />
            </div>
          );
        })}
      </div>

      {(breakdown.missingEvidence || []).length > 0 && !compact && (
        <p className="flex items-start gap-1.5 text-[0.7rem] leading-snug text-warn">
          <TriangleAlert aria-hidden="true" size={12} className="mt-[2px] shrink-0" />
          <span className="min-w-0">{breakdown.missingEvidence.join(' · ')}</span>
        </p>
      )}

      {!compact && (
        <p className="text-[0.65rem] leading-snug text-faint">
          Rubric v{breakdown.version ?? 2}: {SCORE_RUBRIC}
        </p>
      )}
    </div>
  );
}
