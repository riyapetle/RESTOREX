/**
 * components/ProgressBar.jsx — horizontal meter for checklist completion and
 * any done/total ratio. `value`/`max` are counts from the API; the label is
 * rendered as text as well as width, so the bar is never the only signal.
 */
const TONE_BG = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  fail: 'bg-fail',
  brand: 'bg-brand',
};

export default function ProgressBar({
  value = 0,
  max = 1,
  tone = 'brand',
  label,
  valueLabel,
  showLabel = true,
}) {
  const safeMax = max > 0 ? max : 0;
  const pct = safeMax > 0 ? Math.min(100, Math.round((value / safeMax) * 100)) : 0;

  return (
    <div className="flex w-full flex-col gap-1.5">
      {(label || showLabel) && (
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="font-semibold text-muted">{label}</span>
          <span className="font-bold tabular-nums text-fog">
            {valueLabel ?? `${value} / ${max}`}
          </span>
        </div>
      )}
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-label={label || 'progress'}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${TONE_BG[tone] || TONE_BG.brand}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
