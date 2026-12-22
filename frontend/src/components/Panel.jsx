/**
 * components/Panel.jsx — the standard rounded card with an optional header
 * (title + hint on the left, one action on the right). Every section of every
 * page uses this so padding, radius and border never drift.
 */
export default function Panel({
  title,
  hint,
  actions,
  children,
  footer,
  padded = true,
  accent = false,
  className = '',
  bodyClassName = '',
}) {
  return (
    <section className={`card flex flex-col ${accent ? 'card-accent' : ''} ${className}`}>
      {(title || actions) && (
        <div className="flex items-start justify-between gap-3 border-b border-line px-[var(--s3)] py-[var(--s2)]">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-bold tracking-wide text-fog">{title}</h2>}
            {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={`flex-1 ${padded ? 'p-[var(--s3)]' : ''} ${bodyClassName}`}>{children}</div>
      {footer && (
        <div className="border-t border-line px-[var(--s3)] py-[var(--s2)] text-xs text-muted">
          {footer}
        </div>
      )}
    </section>
  );
}
