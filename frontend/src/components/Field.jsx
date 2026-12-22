/**
 * components/Field.jsx — label + control + hint/error wrapper, so every form
 * control in the app gets a real <label> and the same vertical rhythm.
 * `error` is filled from the api layer's fieldErrors map (the backend returns
 * details.errors: [{ field, message }]).
 */
export default function Field({
  label,
  htmlFor,
  hint,
  error,
  required = false,
  className = '',
  children,
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={htmlFor} className="text-xs font-semibold text-fog">
        {label}
        {required && <span className="ml-1 text-fail" aria-hidden="true">*</span>}
      </label>
      {children}
      {error ? (
        <p className="text-[0.7rem] font-medium text-fail">{error}</p>
      ) : (
        hint && <p className="text-[0.7rem] leading-snug text-muted">{hint}</p>
      )}
    </div>
  );
}

/** Shared class list so inputs inside Field stay consistent. */
export function inputClass(hasError) {
  return `input ${hasError ? 'input-invalid' : ''}`;
}
