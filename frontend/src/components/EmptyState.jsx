/**
 * components/EmptyState.jsx — a real empty state, not a blank panel: says what
 * is missing and offers the action that fills it. Used by every list on the
 * six pages.
 */
import { Inbox } from 'lucide-react';

export default function EmptyState({
  icon: Icon = Inbox,
  title,
  message,
  action,
  compact = false,
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line text-center ${
        compact ? 'px-[var(--s2)] py-[var(--s3)]' : 'px-[var(--s3)] py-[var(--s5)]'
      }`}
    >
      <span className="grid h-11 w-11 place-items-center rounded-full bg-brand/10 text-brand">
        <Icon aria-hidden="true" size={20} />
      </span>
      <p className="text-sm font-semibold text-fog">{title}</p>
      {message && <p className="max-w-md text-xs leading-relaxed text-muted">{message}</p>}
      {action && <div className="mt-1.5">{action}</div>}
    </div>
  );
}
