/**
 * pages/Simulations.jsx — choose a service, choose a failure scenario, run it.
 * The blast radius is never calculated in the browser: POST /simulations stores
 * the snapshot and GET /simulations/:id/impact re-derives the analysis from it
 * (worst-case RTO, services over a 24-hour target, affected-by-depth). The API's
 * own "controlled software simulation" note is shown next to the numbers.
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ClipboardCheck, GitBranch, History, Radio, Server, Trash2, Zap,
} from 'lucide-react';
import PageHeader from '../components/PageHeader.jsx';
import Panel from '../components/Panel.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import LoadingState from '../components/LoadingState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import EmptyState from '../components/EmptyState.jsx';
import SimulatedNotice from '../components/SimulatedNotice.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Field, { inputClass } from '../components/Field.jsx';
import { useApi, useAction } from '../hooks/useApi.js';
import { useAuth } from '../hooks/useAuth.jsx';
import * as serviceService from '../services/service.service.js';
import * as simulationService from '../services/simulation.service.js';
import {
  SEVERITY_LABELS, SEVERITY_TONES, SERVICE_TYPE_LABELS, SERVICE_TYPE_TO_FAILURE,
} from '../utils/constants.js';
import { formatMinutes, formatDateTime, oneLine } from '../utils/format.js';

export default function Simulations() {
  const { canWrite, canDelete, isAuthenticated } = useAuth();

  const services = useApi(() => serviceService.listServices(), []);
  const scenarios = useApi(() => simulationService.fetchScenarios(), []);
  const list = useApi(() => simulationService.listSimulations(), []);

  const [selectedId, setSelectedId] = useState(null);
  const impact = useApi(
    () => (selectedId ? simulationService.getSimulationImpact(selectedId) : Promise.resolve(null)),
    [selectedId],
  );

  const [pick, setPick] = useState({ failedServiceId: '', failureType: '', scenarioName: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const run = useAction();
  const remove = useAction();
  const [confirm, setConfirm] = useState(null);

  const serviceList = services.data?.services || [];
  const scenarioList = scenarios.data?.scenarios || [];
  const simulations = list.data?.simulations || [];

  /** Picking a service pre-fills the scenario its type usually fails with. */
  const chooseService = (id) => {
    const svc = serviceList.find((s) => s._id === id);
    const wanted = SERVICE_TYPE_TO_FAILURE[svc?.type];
    const guess = scenarioList.find((sc) => sc.failureType === wanted);
    setPick((p) => ({
      failedServiceId: id,
      failureType: p.failureType || guess?.failureType || '',
      scenarioName: p.scenarioName || guess?.label || '',
    }));
  };

  /** Switching scenario rewrites the name only if it is still the auto-filled one. */
  const chooseScenario = (failureType) => {
    const sc = scenarioList.find((s) => s.failureType === failureType);
    const autoFilled = !pick.scenarioName.trim()
      || scenarioList.some((s) => s.label === pick.scenarioName);
    setPick((p) => ({
      ...p,
      failureType,
      scenarioName: autoFilled ? (sc?.label || p.scenarioName) : p.scenarioName,
    }));
  };

  const submitRun = async () => {
    setFieldErrors({});
    const outcome = await run.run(
      () => simulationService.runSimulation({
        failedServiceId: pick.failedServiceId,
        scenarioName: pick.scenarioName.trim(),
        failureType: pick.failureType || null,
      }),
      {
        onDone: (res) => {
          setSelectedId(res.simulation._id);
          list.refresh();
          services.refresh();
        },
      },
    );
    if (outcome.ok) setFieldErrors({});
    else setFieldErrors(outcome.fieldErrors || {});
  };

  const runDelete = async () => {
    const outcome = await remove.run(
      () => simulationService.deleteSimulation(confirm._id),
      { onDone: () => list.refresh() },
    );
    if (outcome.ok) {
      if (selectedId === confirm._id) setSelectedId(null);
      setConfirm(null);
    }
    return outcome;
  };

  const selected = useMemo(
    () => simulations.find((s) => s._id === selectedId) || null,
    [simulations, selectedId],
  );

  const chosenService = serviceList.find((s) => s._id === pick.failedServiceId);
  const chosenScenario = scenarioList.find((s) => s.failureType === pick.failureType);
  const readyToRun = Boolean(pick.failedServiceId && pick.failureType && pick.scenarioName.trim().length >= 3);

  return (
    <div className="flex flex-col gap-[var(--s3)]">
      <PageHeader
        title="Failure Simulations"
        description="Fail one service on purpose and read the blast radius the API works out from your dependency graph."
        badge={{ tone: 'info', label: `${list.data?.count ?? '—'} runs on record` }}
      />

      <SimulatedNotice text={impact.data?.impact?.note || scenarios.data?.note} />

      <div className="grid grid-cols-1 gap-[var(--s3)] lg:grid-cols-12">
        <Panel
          className="lg:col-span-5"
          title="Run a simulation"
          hint="Choose the service that fails, then the kind of failure."
          footer={canWrite
            ? `${scenarioList.length} scenarios offered by GET /simulations/scenarios`
            : 'Simulations change data, so an engineer or admin account is required.'}
        >
          {services.loading ? <LoadingState rows={4} />
            : services.error ? <ErrorState message={services.error} onRetry={services.refresh} compact />
            : serviceList.length === 0 ? (
              <EmptyState
                icon={Server}
                title="No services registered"
                message="Add at least one service in Infrastructure — a simulation needs something to break."
                action={<Link to="/infrastructure" className="btn btn-ghost btn-sm">Open Infrastructure</Link>}
              />
            ) : (
              <div className="flex flex-col gap-[var(--s2)]">
                <Field
                  label="Service that fails"
                  htmlFor="sim-service"
                  required
                  hint={chosenService
                    ? `${SERVICE_TYPE_LABELS[chosenService.type] || chosenService.type} · RTO ${formatMinutes(chosenService.rto)}`
                    : 'The outage starts here.'}
                  error={fieldErrors.failedServiceId}
                >
                  <select
                    id="sim-service"
                    className={inputClass(fieldErrors.failedServiceId)}
                    value={pick.failedServiceId}
                    disabled={!canWrite}
                    onChange={(event) => chooseService(event.target.value)}
                  >
                    <option value="">Select a service…</option>
                    {serviceList.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name} — {SERVICE_TYPE_LABELS[s.type] || s.type}
                      </option>
                    ))}
                  </select>
                </Field>

                <div className="flex flex-col gap-1.5">
                  <p id="sim-scenario-label" className="text-xs font-semibold text-fog">
                    Failure scenario<span className="ml-1 text-fail" aria-hidden="true">*</span>
                  </p>
                  {scenarios.loading ? <LoadingState rows={3} />
                    : scenarios.error ? <ErrorState message={scenarios.error} onRetry={scenarios.refresh} compact /> : (
                      <div
                        role="radiogroup"
                        aria-labelledby="sim-scenario-label"
                        className="flex max-h-[19rem] flex-col gap-2 overflow-y-auto pr-1"
                      >
                        {scenarioList.map((sc) => {
                          const on = pick.failureType === sc.failureType;
                          return (
                            <label
                              key={sc.failureType}
                              className={`cursor-pointer rounded-lg border px-3 py-2.5 transition-colors ${
                                on ? 'border-brand/60 bg-brand/10' : 'border-line bg-elevated/40 hover:border-line hover:bg-elevated'
                              }`}
                            >
                              <span className="flex items-start gap-2.5">
                                <input
                                  type="radio"
                                  name="failureType"
                                  value={sc.failureType}
                                  checked={on}
                                  disabled={!canWrite}
                                  onChange={() => chooseScenario(sc.failureType)}
                                  className="mt-0.5 shrink-0 accent-[var(--color-brand)]"
                                />
                                <span className="min-w-0">
                                  <span className="block text-xs font-bold text-fog">{sc.label}</span>
                                  <span className="mt-0.5 block text-[0.72rem] leading-snug text-muted">{sc.description}</span>
                                  <span className="mt-1 block text-[0.65rem] uppercase tracking-[0.08em] text-faint">
                                    {sc.checklistSteps} recovery steps
                                  </span>
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  {fieldErrors.failureType && (
                    <p className="text-[0.7rem] font-medium text-fail">{fieldErrors.failureType}</p>
                  )}
                  {chosenScenario && (
                    <p className="text-[0.7rem] leading-snug text-muted">
                      Starting point for the {chosenScenario.checklistSteps}-step recovery checklist a drill built from this run will use.
                    </p>
                  )}
                </div>

                <Field
                  label="Scenario name"
                  htmlFor="sim-name"
                  required
                  hint="3–120 characters. Saved with the run so the history stays readable."
                  error={fieldErrors.scenarioName}
                >
                  <input
                    id="sim-name"
                    className={inputClass(fieldErrors.scenarioName)}
                    value={pick.scenarioName}
                    maxLength={120}
                    disabled={!canWrite}
                    placeholder="Primary database offline"
                    onChange={(event) => setPick((p) => ({ ...p, scenarioName: event.target.value }))}
                  />
                </Field>

                {run.error && <ErrorState message={run.error} compact />}

                {canWrite ? (
                  <button
                    type="button"
                    className="btn btn-primary w-full"
                    disabled={!readyToRun || run.pending}
                    onClick={submitRun}
                  >
                    <Zap aria-hidden="true" size={15} />
                    {run.pending ? 'Simulating failure…' : 'Run simulation'}
                  </button>
                ) : (
                  <p className="rounded-lg border border-line bg-elevated/50 px-3 py-2.5 text-xs leading-relaxed text-muted">
                    You are signed in as a <strong className="text-fog">viewer</strong>, so the run button is
                    disabled. Viewers can read every simulation and its impact.{' '}
                    <Link to="/login" className="font-semibold text-accent hover:underline">Sign in as an engineer</Link>
                    {' '}to create runs.
                  </p>
                )}
              </div>
            )}
        </Panel>

        <ImpactPanel
          state={impact}
          selected={selected}
          onRetry={impact.refresh}
          onStartDrill={selected ? `/drills?simulation=${selected._id}` : '/drills'}
        />
      </div>

      <Panel
        title="Simulation history"
        hint="Newest first, straight from GET /simulations. Select a run to re-derive its impact."
        padded={false}
        footer={list.data
          ? `${list.data.count} run${list.data.count === 1 ? '' : 's'} returned by the API`
          : 'Loading runs…'}
      >
        {list.loading ? <LoadingState rows={4} />
          : list.error ? <div className="p-[var(--s3)]"><ErrorState message={list.error} onRetry={list.refresh} /></div>
          : simulations.length === 0 ? (
            <EmptyState
              icon={History}
              title="No simulations yet"
              message="Run one above. RESTOREX stores the affected-service snapshot with each run, so the record survives even if a service is renamed later."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[46rem] border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="table-head">Scenario</th>
                    <th className="table-head">Failed service</th>
                    <th className="table-head">Affected</th>
                    <th className="table-head">Severity</th>
                    <th className="table-head">Run at</th>
                    <th className="table-head"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {simulations.map((sim) => {
                    const svc = sim.failedServiceId || {};
                    const sev = sim.summary?.severity || 'none';
                    const on = sim._id === selectedId;
                    return (
                      <tr
                        key={sim._id}
                        tabIndex={0}
                        aria-selected={on}
                        onClick={() => setSelectedId(sim._id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setSelectedId(sim._id);
                          }
                        }}
                        className={`table-row cursor-pointer ${on ? 'bg-brand/10' : ''}`}
                      >
                        <td className="px-[var(--s2)] py-2.5 align-top">
                          <span className="block font-semibold text-fog">{sim.scenarioName}</span>
                          <span className="block text-[0.7rem] text-faint">
                            {sim.failureType ? sim.failureType.replace(/_/g, ' ') : 'custom scenario'}
                            {sim.status !== 'completed' ? ` · ${sim.status}` : ''}
                          </span>
                        </td>
                        <td className="px-[var(--s2)] py-2.5 align-top text-muted">
                          {svc.name || <span className="text-faint">service deleted</span>}
                          {svc.type && (
                            <span className="block text-[0.7rem] text-faint">
                              {SERVICE_TYPE_LABELS[svc.type] || svc.type}
                            </span>
                          )}
                        </td>
                        <td className="px-[var(--s2)] py-2.5 align-top text-muted">
                          {sim.summary?.totalAffected ?? 0}
                          <span className="block text-[0.7rem] text-faint">
                            {sim.summary?.directCount ?? 0} direct · {sim.summary?.indirectCount ?? 0} indirect
                          </span>
                        </td>
                        <td className="px-[var(--s2)] py-2.5 align-top">
                          <StatusBadge tone={SEVERITY_TONES[sev] || 'info'} label={SEVERITY_LABELS[sev] || sev} size="sm" />
                        </td>
                        <td className="px-[var(--s2)] py-2.5 align-top text-muted whitespace-nowrap">
                          {formatDateTime(sim.createdAt)}
                        </td>
                        <td className="px-[var(--s2)] py-2.5 align-top">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              className="icon-btn"
                              title="View impact"
                              aria-label={`View impact of ${sim.scenarioName}`}
                              onClick={(event) => { event.stopPropagation(); setSelectedId(sim._id); }}
                            >
                              <GitBranch aria-hidden="true" size={15} />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                className="icon-btn icon-btn-danger"
                                title="Delete run"
                                aria-label={`Delete ${sim.scenarioName}`}
                                disabled={remove.pending}
                                onClick={(event) => { event.stopPropagation(); setConfirm(sim); remove.clearError(); }}
                              >
                                <Trash2 aria-hidden="true" size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
      </Panel>

      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete simulation run"
        message={confirm
          ? `“${confirm.scenarioName}” and its stored blast-radius snapshot will be removed from history. Reports that referenced it will no longer find it. Simulations that a recovery drill was started from are refused by the API rather than edited.`
          : ''}
        confirmLabel="Delete run"
        pending={remove.pending}
        error={remove.error}
        onConfirm={runDelete}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

/**
 * The blast radius for one run. Everything here is the API's arithmetic
 * (utils/graph.js + the stored snapshot) — the page only formats it. A run whose
 * failed service was later deleted answers 409, and that message is shown as-is.
 */
function ImpactPanel({ state, selected, onRetry, onStartDrill }) {
  const { isAuthenticated } = useAuth();
  const body = state.data;
  const head = body?.impact;

  return (
    <Panel
      className="lg:col-span-7"
      accent
      title="Blast radius"
      hint={selected
        ? `${selected.scenarioName} · re-calculated by GET /simulations/${selected._id}/impact`
        : 'Select a run to see what goes down with it.'}
      footer={head
        ? <SimulatedNotice size="sm" text={head.note} className="border-0 bg-transparent px-0 py-0" />
        : 'No run selected.'}
    >
      {!selected ? (
        <EmptyState
          icon={Radio}
          title="Nothing selected"
          message="Pick a service and a scenario on the left, or choose a run from the history below. The analysis is stored with the run, so old results stay readable even after the graph changes."
        />
      ) : state.loading ? (
        <LoadingState rows={5} label="Calculating impact…" />
      ) : state.error ? (
        <ErrorState message={state.error} onRetry={onRetry} />
      ) : !head ? (
        // a run can be selected for one render before its impact fetch has
        // produced a body — show the spinner instead of reading head.*
        <LoadingState rows={5} label="Calculating impact…" />
      ) : (
        <div className="flex flex-col gap-[var(--s2)]">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              tone={SEVERITY_TONES[head.severity] || 'info'}
              label={`${SEVERITY_LABELS[head.severity] || head.severity} impact`}
            />
            <span className="text-xs text-muted">
              {head.scenarioLabel || oneLine(selected.scenarioName)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Metric label="Services affected" value={String(head.totalAffected)} />
            <Metric label="Direct dependents" value={String(head.directCount)} />
            <Metric label="Indirect dependents" value={String(head.indirectCount)} />
            <Metric label="Deepest hop" value={head.maxDepth ? `${head.maxDepth} levels` : '—'} />
            <Metric
              label="Worst-case RTO"
              value={head.worstCaseRtoMinutes == null ? '—' : formatMinutes(head.worstCaseRtoMinutes)}
              tone={head.worstCaseRtoMinutes > 1440 ? 'fail' : 'fog'}
            />
            <Metric
              label="Over 24 h RTO"
              value={String(head.servicesOver24hRto ?? 0)}
              tone={head.servicesOver24hRto > 0 ? 'warn' : 'fog'}
            />
          </div>

          <p className="text-xs leading-relaxed text-muted">
            <strong className="text-fog">{body.failedService?.name || selected.failedServiceId?.name || 'The failed service'}</strong>{' '}
            goes down first. Everything below is knocked out by the dependency
            paths RESTOREX followed from it — one hop is a direct dependent, two
            or more are collateral.
          </p>

          <AffectedList
            title="Directly affected"
            caption={`${body.directlyAffected?.length ?? 0} service${body.directlyAffected?.length === 1 ? '' : 's'} that depend on it directly`}
            items={body.directlyAffected}
            empty="Nothing depends on this service yet, so the outage stops here."
          />
          <AffectedList
            title="Indirectly affected"
            caption={`${body.indirectlyAffected?.length ?? 0} service${body.indirectlyAffected?.length === 1 ? '' : 's'} two or more hops away`}
            items={body.indirectlyAffected}
            empty="No second-order damage from this failure."
          />

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Link to={onStartDrill} className="btn btn-primary btn-sm">
              <ClipboardCheck aria-hidden="true" size={14} /> Start a recovery drill
            </Link>
            <Link to="/reports" className="btn btn-ghost btn-sm">Open in Reports</Link>
            {!isAuthenticated && (
              <span className="text-[0.7rem] text-faint">Drills need an account — signing in keeps the checklist on the server.</span>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}

/* Tailwind only compiles literal class names, so the tone maps to full strings. */
const METRIC_TONES = {
  fog: 'text-fog',
  warn: 'text-warn',
  fail: 'text-fail',
  ok: 'text-ok',
};

function Metric({ label, value, tone = 'fog' }) {
  return (
    <div className="rounded-lg border border-line bg-elevated/50 px-3 py-2.5">
      <p className="text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-faint">{label}</p>
      <p className={`mt-1 text-base font-extrabold ${METRIC_TONES[tone] || METRIC_TONES.fog}`}>{value}</p>
    </div>
  );
}

function AffectedList({ title, caption, items = [], empty }) {
  return (
    <div className="rounded-lg border border-line">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-3 py-2">
        <h3 className="text-xs font-bold uppercase tracking-[0.07em] text-fog">{title}</h3>
        <p className="text-[0.7rem] text-faint">{caption}</p>
      </div>
      {items.length === 0 ? (
        <p className="px-3 py-3 text-xs leading-relaxed text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((item) => (
            <li key={`${item.serviceId || item.name}-${item.depth}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-fog">{item.name}</span>
                <span className="block text-[0.7rem] text-faint">
                  {SERVICE_TYPE_LABELS[item.type] || item.type} · hop {item.depth}
                </span>
              </span>
              <span className="text-[0.7rem] text-muted whitespace-nowrap">RTO {formatMinutes(item.rto)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
