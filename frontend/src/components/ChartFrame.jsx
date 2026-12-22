/**
 * components/ChartFrame.jsx — shared Recharts pieces so every chart on the
 * Analytics page draws with the same tokens (grid line colour, tick colour,
 * tooltip surface, series palette) instead of Recharts' light defaults.
 * Nothing here computes data: the pages pass rows straight from the API.
 */
import { ResponsiveContainer, Tooltip } from 'recharts';

/** Palette follows the @theme colours in index.css, in step of importance. */
export const SERIES_COLORS = [
  '#3b82f6', // brand blue
  '#22d3ee', // accent cyan
  '#34d399', // ok
  '#fbbf24', // warn
  '#f87171', // fail
  '#fb7185', // crit
  '#818cf8', // indigo (extra categories)
  '#94a3b8', // muted
];

/** Status-keyed colours, so "failed" is red on every chart. */
export const STATUS_COLORS = {
  healthy: '#34d399',
  warning: '#fbbf24',
  failed: '#f87171',
  scheduled: '#3b82f6',
  in_progress: '#fbbf24',
  completed: '#34d399',
};

/** Keyed by utils/constants.js scoreTone() output. */
export const SCORE_COLORS = {
  ok: '#34d399',
  warn: '#fbbf24',
  fail: '#f87171',
  info: '#64748b',
};

export const AXIS_PROPS = {
  stroke: '#64748b',
  tick: { fill: '#94a3b8', fontSize: 11 },
  tickLine: false,
  axisLine: false,
};

export const GRID_PROPS = { stroke: '#1e293b', strokeDasharray: '3 3', vertical: false };

/** Dark tooltip that prints the label plus one line per series. */
function RestoreTooltip({ active, payload, label, labelForm }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-elevated px-3 py-2 text-xs shadow-lg">
      {label !== undefined && (
        <p className="mb-1 font-semibold text-fog">
          {labelForm ? labelForm(label) : String(label)}
        </p>
      )}
      {payload.map((entry) => (
        <p key={entry.dataKey ?? entry.name} className="flex items-center gap-2 text-muted">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: entry.color || entry.payload?.fill }}
            aria-hidden="true"
          />
          <span>{entry.name}</span>
          <span className="ml-auto font-semibold tabular-nums text-fog">
            {typeof entry.value === 'number' ? entry.value.toLocaleString() : (entry.value ?? '—')}
          </span>
        </p>
      ))}
    </div>
  );
}

/** <Tooltip> pre-wired to the dark tooltip. */
export function ChartTooltip({ labelForm, ...rest }) {
  return <Tooltip content={<RestoreTooltip labelForm={labelForm} />} cursor={{ fill: 'rgb(148 163 184 / 0.07)' }} {...rest} />;
}

/** Recharts needs a sized parent; this gives it one that never collapses. */
export function ChartArea({ height = 260, children }) {
  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}

/** Legend swatches for charts whose colour comes from a key, not a series. */
export function ChartKey({ items }) {
  if (!items?.length) return null;
  return (
    <ul className="mt-[var(--s2)] flex flex-wrap gap-x-3 gap-y-1.5">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5 text-[0.7rem] text-muted">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
          {item.label}
          {item.value !== undefined && <span className="tabular-nums text-faint">· {item.value}</span>}
        </li>
      ))}
    </ul>
  );
}
