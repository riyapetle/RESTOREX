/**
 * components/PageHeader.jsx — the title block at the top of every page:
 * heading, one-line description, optional badge and the page's actions
 * (primary button on the right).
 *
 * `badge` is either a rendered node or the shorthand { tone, label }, which is
 * drawn as a StatusBadge.
 */
import StatusBadge from './StatusBadge.jsx';

export default function PageHeader({ title, description, actions, badge }) {
  const badgeNode = badge && typeof badge === 'object' && 'label' in badge
    ? <StatusBadge tone={badge.tone} label={badge.label} size="sm" />
    : badge;

  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-fog sm:text-[1.7rem]">{title}</h1>
          {badgeNode}
        </div>
        {description && (
          <p className="mt-1.5 max-w-3xl text-sm text-muted">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
}
