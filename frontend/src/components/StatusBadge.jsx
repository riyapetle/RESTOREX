/**
 * components/StatusBadge.jsx — small coloured pill for any state in the app:
 * service status, drill status, blast-radius severity, RTO/RPO verdict.
 *
 *   <StatusBadge tone="ok" label="Healthy" />
 *   <StatusBadge tone={SEVERITY_TONES[simulation.summary.severity]}
 *                label={SEVERITY_LABELS[...]} />
 *
 * tone: 'ok' | 'warn' | 'fail' | 'crit' | 'info'   ('pending' kept as an alias
 * for 'warn'). Colour only carries meaning alongside the text label, so the
 * pill is never the only signal.
 */
const TONES = {
  ok: 'text-ok border-ok/35 bg-ok/12',
  warn: 'text-warn border-warn/35 bg-warn/12',
  fail: 'text-fail border-fail/35 bg-fail/12',
  crit: 'text-crit border-crit/40 bg-crit/14',
  info: 'text-muted border-line bg-muted/10',
};

export default function StatusBadge({ tone = 'info', label, children, size = 'md', dot = true }) {
  const resolved = tone === 'pending' ? 'warn' : tone;
  const cls = TONES[resolved] || TONES.info;
  const sizing = size === 'sm' ? 'px-2 py-0.5 text-[0.68rem]' : 'px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-semibold ${cls} ${sizing}`}
    >
      {dot && <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />}
      {children ?? label}
    </span>
  );
}
