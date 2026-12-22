/**
 * components/ServiceFormModal.jsx — add / edit an infrastructure service.
 * The same form serves both: `initial` is the service being edited (or null for
 * a new one). RTO and RPO are entered in minutes because that is what the API
 * stores and what the score compares against; the helper line repeats the value
 * in plain time so nobody has to do minute maths. Field errors come from the
 * API (details.errors[]) so the rules stay the backend's.
 */
import { useState } from 'react';
import Modal from './Modal.jsx';
import Field, { inputClass } from './Field.jsx';
import { SERVICE_TYPES, SERVICE_STATUSES, SERVICE_TYPE_LABELS } from '../utils/constants.js';
import { formatMinutes } from '../utils/format.js';

const BLANK = { name: '', type: 'backend', status: 'healthy', rto: '60', rpo: '15', description: '' };

export default function ServiceFormModal({ open, initial, pending, error, fieldErrors = {}, onSubmit, onClose }) {
  const [values, setValues] = useState(() => toForm(initial));
  const [touched, setTouched] = useState(false);

  // a fresh open (or switching between rows) must reset the form
  const openKey = initial?._id || 'new';
  const [lastKey, setLastKey] = useState(openKey);
  if (open && lastKey !== openKey) {
    setLastKey(openKey);
    setValues(toForm(initial));
    setTouched(false);
  }

  const set = (key) => (event) => {
    setValues((v) => ({ ...v, [key]: event.target.value }));
    setTouched(true);
  };

  const rto = Number(values.rto);
  const rpo = Number(values.rpo);
  // an emptied number field would coerce to 0 (a real, misleading target), so
  // blank counts as invalid here and the message lands under that field.
  const invalid = {
    name: values.name.trim().length < 2,
    rto: values.rto.trim() === '' || Number.isNaN(rto) || rto < 0 || rto > 10080,
    rpo: values.rpo.trim() === '' || Number.isNaN(rpo) || rpo < 0 || rpo > 10080,
  };
  const HINTS = {
    name: 'Service name must be at least 2 characters',
    rto: 'RTO must be between 0 and 10080 minutes',
    rpo: 'RPO must be between 0 and 10080 minutes',
  };
  // the API's message wins, then the local one, so a field never shows two
  const shown = (key) => fieldErrors[key]
    || (touched && invalid[key] ? HINTS[key] : '')
    || undefined;
  const localError = ['name', 'rto', 'rpo'].filter((k) => invalid[k]).map((k) => HINTS[k])[0] || '';

  return (
    <Modal
      open={open}
      title={initial ? `Edit ${initial.name}` : 'Add infrastructure service'}
      description="RTO and RPO are recovery targets in minutes (max 7 days)."
      onClose={onClose}
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={pending || (touched && localError)}
            onClick={() => onSubmit({
              name: values.name.trim(),
              type: values.type,
              status: values.status,
              rto,
              rpo,
              description: values.description.trim(),
            })}
          >
            {pending ? 'Saving…' : initial ? 'Save changes' : 'Create service'}
          </button>
        </>
      }
    >
      <form
        className="flex flex-col gap-[var(--s2)]"
        onSubmit={(event) => {
          event.preventDefault();
          // Enter in a text field reaches this even though the button is disabled
          if (localError) { setTouched(true); return; }
          onSubmit({
            name: values.name.trim(), type: values.type, status: values.status,
            rto, rpo, description: values.description.trim(),
          });
        }}
      >
        <Field label="Service name" htmlFor="svc-name" required error={shown('name')}>
          <input id="svc-name" className={inputClass(Boolean(shown('name')))} value={values.name} onChange={set('name')} placeholder="payments-api" maxLength={80} />
        </Field>

        <div className="grid grid-cols-1 gap-[var(--s2)] sm:grid-cols-2">
          <Field label="Type" htmlFor="svc-type" error={fieldErrors.type}>
            <select id="svc-type" className={inputClass(fieldErrors.type)} value={values.type} onChange={set('type')}>
              {SERVICE_TYPES.map((t) => <option key={t} value={t}>{SERVICE_TYPE_LABELS[t] || t}</option>)}
            </select>
          </Field>

          <Field label="Current status" htmlFor="svc-status" error={fieldErrors.status}>
            <select id="svc-status" className={inputClass(fieldErrors.status)} value={values.status} onChange={set('status')}>
              {SERVICE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>

          <Field
            label="RTO target (minutes)"
            htmlFor="svc-rto"
            required
            hint={Number.isFinite(rto) && !invalid.rto ? `= ${formatMinutes(rto)}` : undefined}
            error={shown('rto')}
          >
            <input id="svc-rto" type="number" min="0" max="10080" step="1" className={inputClass(Boolean(shown('rto')))} value={values.rto} onChange={set('rto')} />
          </Field>

          <Field
            label="RPO target (minutes)"
            htmlFor="svc-rpo"
            required
            hint={Number.isFinite(rpo) && !invalid.rpo ? `= ${formatMinutes(rpo)}` : undefined}
            error={shown('rpo')}
          >
            <input id="svc-rpo" type="number" min="0" max="10080" step="1" className={inputClass(Boolean(shown('rpo')))} value={values.rpo} onChange={set('rpo')} />
          </Field>
        </div>

        <Field label="Description" htmlFor="svc-desc" hint="What the service does and why it matters for recovery." error={fieldErrors.description}>
          <textarea id="svc-desc" rows={3} maxLength={500} className={inputClass(fieldErrors.description)} value={values.description} onChange={set('description')} />
        </Field>

        {error && (
          <p role="alert" className="rounded-lg border border-fail/35 bg-fail/10 px-3 py-2 text-xs text-fail">{error}</p>
        )}
      </form>
    </Modal>
  );
}

function toForm(service) {
  if (!service) return { ...BLANK };
  return {
    name: service.name || '',
    type: service.type || 'backend',
    status: service.status || 'healthy',
    rto: String(service.rto ?? ''),
    rpo: String(service.rpo ?? ''),
    description: service.description || '',
  };
}
