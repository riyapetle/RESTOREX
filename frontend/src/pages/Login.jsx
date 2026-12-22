/**
 * pages/Login.jsx — sign in / create account.
 * The platform's write routes (services, dependencies, simulations, drills,
 * analytics writes) all require a JWT, so this is the front door. Validation
 * errors come back from the API as details.errors[] and are mapped onto the
 * individual fields by the Axios layer — nothing here duplicates the backend's
 * rules. Below the form is the demo seed hint, only meaningful after
 * `npm run seed:demo` in backend/.
 */
import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Activity, Eye, EyeOff, Network, ShieldHalf, TriangleAlert } from 'lucide-react';
import Field, { inputClass } from '../components/Field.jsx';
import SimulatedNotice from '../components/SimulatedNotice.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { APP_NAME, APP_TAGLINE } from '../utils/constants.js';

const HIGHLIGHTS = [
  { icon: Network, text: 'Map every service and the dependencies between them.' },
  { icon: Activity, text: 'Simulate failures and read the real blast radius.' },
  { icon: ShieldHalf, text: 'Score recovery readiness against RTO and RPO.' },
];

export default function Login() {
  const { signIn, signUp, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const target = location.state?.from || '/';

  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'engineer' });
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const set = (key) => (event) => {
    setForm((f) => ({ ...f, [key]: event.target.value }));
    setFieldErrors((e) => ({ ...e, [key]: '' }));
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError('');
    setFieldErrors({});
    try {
      if (mode === 'login') await signIn({ email: form.email, password: form.password });
      else await signUp({ name: form.name, email: form.email, password: form.password, role: form.role });
      navigate(target, { replace: true });
    } catch (err) {
      setFormError(err.message || 'Could not reach the server');
      setFieldErrors(err.fieldErrors || {});
    } finally {
      setBusy(false);
    }
  };

  if (isAuthenticated) return <Navigate to={target} replace />;

  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-[var(--s4)] py-[var(--s5)] lg:grid lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
      <section className="flex flex-col gap-[var(--s3)]">
        <div className="flex items-center gap-2.5">
          <ShieldHalf aria-hidden="true" size={26} className="text-accent" />
          <div>
            <p className="text-xl font-extrabold tracking-wide text-fog">{APP_NAME}</p>
            <p className="text-[0.7rem] uppercase tracking-[0.16em] text-faint">{APP_TAGLINE}</p>
          </div>
        </div>

        <h1 className="text-2xl font-extrabold leading-tight text-fog sm:text-[1.75rem]">
          Know whether your platform can actually recover.
        </h1>
        <p className="max-w-[34rem] text-sm leading-relaxed text-muted">
          Sign in to run failure simulations, work through recovery drills and publish
          readiness reports. Read-only visitors can browse services and simulations
          without an account.
        </p>

        <ul className="flex flex-col gap-2">
          {HIGHLIGHTS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-2.5 text-sm text-fog">
              <Icon aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-brand" />
              <span className="min-w-0">{text}</span>
            </li>
          ))}
        </ul>

        <SimulatedNotice />
      </section>

      <section className="card card-accent p-[var(--s4)]">
        <div className="mb-[var(--s3)] flex gap-1 rounded-[var(--radius-btn)] border border-line bg-ink/60 p-1" role="tablist">
          {[
            { key: 'login', label: 'Sign in' },
            { key: 'register', label: 'Create account' },
          ].map(({ key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              className={`flex-1 rounded-[6px] px-3 py-2 text-xs font-bold transition-colors ${
                mode === key ? 'bg-brand text-white' : 'text-muted hover:text-fog'
              }`}
              onClick={() => {
                setMode(key);
                setFormError('');
                setFieldErrors({});
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <form className="flex flex-col gap-[var(--s2)]" onSubmit={onSubmit} noValidate>
          {mode === 'register' && (
            <Field label="Full name" htmlFor="name" required error={fieldErrors.name}>
              <input
                id="name"
                className={inputClass(fieldErrors.name)}
                value={form.name}
                onChange={set('name')}
                autoComplete="name"
                placeholder="Riya Petle"
              />
            </Field>
          )}

          <Field label="Email" htmlFor="email" required error={fieldErrors.email}>
            <input
              id="email"
              type="email"
              className={inputClass(fieldErrors.email)}
              value={form.email}
              onChange={set('email')}
              autoComplete="username"
              placeholder="you@company.com"
            />
          </Field>

          <Field
            label="Password"
            htmlFor="password"
            required
            error={fieldErrors.password}
            hint={mode === 'register' ? 'At least 8 characters.' : undefined}
          >
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                className={`${inputClass(fieldErrors.password)} pr-11`}
                value={form.password}
                onChange={set('password')}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
              <button
                type="button"
                className="absolute inset-y-0 right-0 grid w-10 place-items-center text-faint transition-colors hover:text-fog"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff aria-hidden="true" size={15} /> : <Eye aria-hidden="true" size={15} />}
              </button>
            </div>
          </Field>

          {mode === 'register' && (
            <Field
              label="Access level"
              htmlFor="role"
              hint="Admin access cannot be granted by self-registration."
              error={fieldErrors.role}
            >
              <select id="role" className={inputClass(fieldErrors.role)} value={form.role} onChange={set('role')}>
                <option value="engineer">Engineer — run simulations and drills</option>
                <option value="viewer">Viewer — read only</option>
              </select>
            </Field>
          )}

          {formError && (
            <p role="alert" className="flex items-start gap-2 rounded-lg border border-fail/35 bg-fail/10 px-3 py-2 text-xs text-fail">
              <TriangleAlert aria-hidden="true" size={13} className="mt-[2px] shrink-0" />
              <span className="min-w-0">{formError}</span>
            </p>
          )}

          <button type="submit" className="btn btn-primary mt-1 w-full" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div className="mt-[var(--s3)] border-t border-line pt-[var(--s2)]">
          <p className="text-[0.65rem] font-bold uppercase tracking-[0.14em] text-faint">Demo accounts</p>
          <p className="mt-1 text-[0.7rem] leading-relaxed text-muted">
            After running <code className="rounded bg-ink px-1 py-0.5 text-fog">npm run seed:demo</code> in
            backend/: <span className="text-fog">admin@restorex.demo</span>,{' '}
            <span className="text-fog">engineer@restorex.demo</span> or{' '}
            <span className="text-fog">viewer@restorex.demo</span>, password{' '}
            <span className="text-fog">DemoPass123!</span>
          </p>
        </div>
      </section>
    </div>
  );
}
