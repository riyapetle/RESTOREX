/**
 * components/DependencyFormModal.jsx — record one dependency edge.
 * The wording is deliberately in plain English ("X depends on Y") because the
 * direction is what decides who is knocked out in a simulation: if Y fails, X
 * is affected. Duplicate, self-loop and cycle attempts are rejected by the API
 * (409) and that message is shown here rather than re-implementing graph checks.
 */
import { useEffect, useState } from 'react';
import Modal from './Modal.jsx';
import Field, { inputClass } from './Field.jsx';

export default function DependencyFormModal({
  open,
  services = [],
  pending = false,
  error,
  fieldErrors = {},
  onSubmit,
  onClose,
}) {
  const BLANK = { sourceServiceId: '', dependsOnServiceId: '' };
  const [values, setValues] = useState(BLANK);

  // reset whenever the dialog is opened again
  useEffect(() => {
    if (open) setValues(BLANK);
  }, [open]);

  const samePick = values.sourceServiceId && values.sourceServiceId === values.dependsOnServiceId;
  const ready = Boolean(values.sourceServiceId && values.dependsOnServiceId) && !samePick;

  const set = (key) => (event) => setValues((v) => ({ ...v, [key]: event.target.value }));
  const pickFirstAvailable = (list, excludeId, current) =>
    (current && current !== excludeId ? current : list.find((s) => s._id !== excludeId)?._id || '');

  return (
    <Modal
      open={open}
      title="Add dependency"
      description="If the service on the right fails, the service on the left is affected."
      onClose={onClose}
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={pending || !ready}
            onClick={() => onSubmit(values)}
          >
            {pending ? 'Saving…' : 'Add dependency'}
          </button>
        </>
      }
    >
      <form
        className="flex flex-col gap-[var(--s2)]"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) onSubmit(values);
        }}
      >
        <Field label="Service" htmlFor="dep-source" required error={fieldErrors.sourceServiceId}>
          <select
            id="dep-source"
            className={inputClass(fieldErrors.sourceServiceId)}
            value={values.sourceServiceId}
            onChange={(event) => setValues((v) => ({
              ...v,
              sourceServiceId: event.target.value,
              dependsOnServiceId: pickFirstAvailable(services, event.target.value, v.dependsOnServiceId),
            }))}
          >
            <option value="">Select a service…</option>
            {services.map((s) => (
              <option key={s._id} value={s._id}>{s.name}</option>
            ))}
          </select>
        </Field>

        <Field
          label="Depends on"
          htmlFor="dep-target"
          required
          hint="A database, queue or auth service this one cannot work without."
          error={fieldErrors.dependsOnServiceId || (samePick ? 'A service cannot depend on itself' : undefined)}
        >
          <select
            id="dep-target"
            className={inputClass(fieldErrors.dependsOnServiceId || samePick)}
            value={values.dependsOnServiceId}
            disabled={!values.sourceServiceId}
            onChange={set('dependsOnServiceId')}
          >
            <option value="">{values.sourceServiceId ? 'Select a service…' : 'Pick the first service first'}</option>
            {services
              .filter((s) => s._id !== values.sourceServiceId)
              .map((s) => (
                <option key={s._id} value={s._id}>{s.name}</option>
              ))}
          </select>
        </Field>

        {error && (
          <p role="alert" className="rounded-lg border border-fail/35 bg-fail/10 px-3 py-2 text-xs text-fail">{error}</p>
        )}
      </form>
    </Modal>
  );
}
