/**
 * components/ConfirmDialog.jsx — the gate before any destructive action
 * (delete service, delete dependency edge, delete drill). The confirm button is
 * the caller's async action; while it runs the buttons are disabled and the
 * error from the API (e.g. the 409 "dependencies still reference this service")
 * is shown inside the dialog rather than swallowed.
 */
import Modal from './Modal.jsx';

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  pending = false,
  error,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={pending ? undefined : onCancel}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={pending}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
            disabled={pending}
          >
            {pending ? 'Working…' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm leading-relaxed text-fog">{message}</p>
        {error && (
          <p role="alert" className="rounded-lg border border-fail/35 bg-fail/10 px-3 py-2 text-xs text-fail">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
