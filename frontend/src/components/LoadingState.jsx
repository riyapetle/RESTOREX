/**
 * components/LoadingState.jsx — loading placeholders. `rows` renders table-row
 * skeletons (the shape the real content will take), so the layout does not
 * jump when data lands.
 */
export function SkeletonRows({ rows = 4, className = '', label = 'Loading' }) {
  return (
    <div className={`flex flex-col gap-2 ${className}`} role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-lg border border-line/70 p-3">
          <span className="skeleton h-8 w-8 shrink-0 rounded-md" />
          <span className="skeleton h-3 flex-1" />
          <span className="skeleton h-3 w-16 shrink-0" />
          <span className="skeleton h-3 w-12 shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonBlock({ height = 220 }) {
  return (
    <div role="status" aria-live="polite" className="relative">
      <span className="sr-only">Loading</span>
      <span className="skeleton block w-full" style={{ height }} />
    </div>
  );
}

export default function LoadingState({ rows, label }) {
  // a caller that names what it is waiting for ("Loading services…") must not
  // lose that text just because it also asked for row placeholders
  if (rows) return <SkeletonRows rows={rows} label={label || 'Loading'} />;
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand border-t-transparent" />
      {label || 'Loading…'}
    </div>
  );
}
