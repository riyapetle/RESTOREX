/**
 * components/Modal.jsx — dialog used for add/edit service, add dependency and
 * the delete confirmations. Closes on Escape and on backdrop click, locks body
 * scroll while open, moves focus into the dialog, and returns it to the opener
 * on close. Renders nothing until `open`, so its form state always starts
 * clean.
 */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const SIZES = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
};

export default function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  size = 'md',
}) {
  const panelRef = useRef(null);
  const openerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    openerRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose?.();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    const firstField = panelRef.current?.querySelector(
      'input:not([type="hidden"]), select, textarea, button',
    );
    firstField?.focus();

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (openerRef.current instanceof HTMLElement) openerRef.current.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-[var(--s3)]">
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 bg-ink/80 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`card animate-fade relative flex max-h-[92vh] w-full flex-col overflow-hidden ${SIZES[size]}`}
        style={{ boxShadow: 'var(--shadow-pop)' }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-[var(--s3)] py-[var(--s2)]">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-fog">{title}</h2>
            {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon shrink-0"
            onClick={onClose}
            aria-label="Close"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-[var(--s3)]">{children}</div>

        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-[var(--s3)] py-[var(--s2)]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
