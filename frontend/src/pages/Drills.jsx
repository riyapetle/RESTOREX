/**
 * pages/Drills.jsx — recovery drills. A drill is started from a COMPLETED
 * simulation, then worked step by step: mark each checklist step completed or
 * failed, record the evidence the score is allowed to use (backup restored,
 * dependents verified, documentation), then complete the drill with the actual
 * recovery time and estimated data loss. RTO/RPO snapshots and the Recovery
 * Readiness Score come from the API — nothing here is estimated in the browser.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ClipboardCheck, FileText, Play, Plus, RotateCcw, Save, ShieldCheck,
  Timer, Trash2, TriangleAlert,
} from 'lucide-react';
import PageHeader from '../components/PageHeader.jsx';
import Panel from '../components/Panel.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import LoadingState from '../components/LoadingState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import EmptyState from '../components/EmptyState.jsx';
import SimulatedNotice from '../components/SimulatedNotice.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Modal from '../components/Modal.jsx';
import ProgressBar from '../components/ProgressBar.jsx';
import ScoreBreakdown from '../components/ScoreBreakdown.jsx';
import Field, { inputClass } from '../components/Field.jsx';
import { useApi, useAction } from '../hooks/useApi.js';
import { useAuth } from '../hooks/useAuth.jsx';
import * as drillService from '../services/drill.service.js';
import * as simulationService from '../services/simulation.service.js';
import {
  DEP_VERIFICATION_LABELS, DEP_VERIFICATION_OPTIONS,
  DRILL_STATUS_LABELS, DRILL_STATUS_TONES, OBJECTIVE_TONES, SCORE_RUBRIC,
} from '../utils/constants.js';
import { formatDateTime, formatMinutes, formatScore, oneLine } from '../utils/format.js';

export default function Drills() {
  const { canWrite, canDelete } = useAuth();
  const [params, setParams] = useSearchParams();

  const [statusFilter, setStatusFilter] = useState('');
  // GET /api/drills is engineer/admin only (routes/drill.routes.js), so a viewer
  // gets an explanation instead of a 403 request on every mount.
  const list = useApi(
    () => (canWrite
      ? drillService.listDrills(statusFilter ? { status: statusFilter } : {})
      : Promise.resolve(null)),
    [statusFilter, canWrite],
  );

  const [selectedId, setSelectedId] = useState(null);
  const detail = useApi(
    () => (selectedId ? drillService.getDrill(selectedId) : Promise.resolve(null)),
    [selectedId],
  );

  // the start-a-drill dialog needs a completed simulation to copy from
  const [startOpen, setStartOpen] = useState(false);
  const sims = useApi(() => simulationService.listSimulations(), []);

  const [startPick, setStartPick] = useState({ simulationId: '', customSteps: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [draftSteps, setDraftSteps] = useState(null);

  const start = useAction();
  const saveSteps = useAction();
  const evidence = useAction();
  const finish = useAction();
  const remove = useAction();
  const recalc = useAction();
  const [scoreNote, setScoreNote] = useState('');
  const [confirm, setConfirm] = useState(null);

  const drills = list.data?.drills || [];
  const drill = detail.data?.drill || null;
  const completedSims = (sims.data?.simulations || []).filter((s) => s.status === 'completed');

  // /drills?simulation=<id> (linked from Simulations) opens the dialog ready to go
  useEffect(() => {
    const fromQuery = params.get('simulation');
    if (fromQuery) {
      setStartPick((p) => ({ ...p, simulationId: fromQuery }));
      setStartOpen(true);
      params.delete('simulation');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  /* the checklist is edited locally and saved in one PATCH, so a page of
     ticking does not fire ten requests; it resets whenever another drill loads */
  useEffect(() => {
    setDraftSteps(drill ? (drill.checklistSteps || []).map(defaultStep) : null);
  }, [drill?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const [completion, setCompletion] = useState({ actualRecoveryTime: '', estimatedDataLoss: '' });
  useEffect(() => {
    setCompletion({ actualRecoveryTime: '', estimatedDataLoss: '' });
    finish.clearError();
    setFieldErrors({});
  }, [drill?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const steps = draftSteps || [];
  const doneCount = steps.filter((s) => s.status === 'completed').length;
  const failedCount = steps.filter((s) => s.status === 'failed').length;
  const dirty = useMemo(() => {
    if (!draftSteps || !drill) return false;
    const original = drill.checklistSteps || [];
    return draftSteps.some((s, i) => s.status !== stepStatus(original[i]) || s.label !== original[i]?.label);
  }, [draftSteps, drill]);

  const setStepStatus = (index, status) =>
    setDraftSteps((list0) => list0.map((s, i) => (i === index ? { ...s, status } : s)));
  const setStepLabel = (index, label) =>
    setDraftSteps((list0) => list0.map((s, i) => (i === index ? { ...s, label } : s)));

  const openDrill = (id) => {
    setSelectedId(id);
    saveSteps.clearError();
  };

  const submitStart = async () => {
    setFieldErrors({});
    const custom = startPick.customSteps.split('\n').map((l) => l.trim()).filter(Boolean);
    const outcome = await start.run(
      () => drillService.startDrill({
        simulationId: startPick.simulationId,
        ...(custom.length ? { checklistSteps: custom } : {}),
      }),
      {
        onDone: (res) => {
          setStartOpen(false);
          setStartPick({ simulationId: '', customSteps: '' });
          list.refresh();
          setSelectedId(res.drill._id);
        },
      },
    );
    if (!outcome.ok) setFieldErrors(outcome.fieldErrors || {});
  };

  const submitChecklist = async () => {
    setFieldErrors({});
    const outcome = await saveSteps.run(
      () => drillService.updateChecklist(
        drill._id,
        steps.map((s) => ({ label: s.label, status: s.status })),
      ),
      { onDone: () => detail.refresh() },
    );
    if (!outcome.ok) setFieldErrors(outcome.fieldErrors || {});
  };

  /** Blank = "let the API measure the wall clock", so the field is only sent when typed. */
  const submitComplete = async () => {
    setFieldErrors({});
    const payload = { estimatedDataLoss: Number(completion.estimatedDataLoss || 0) };
    if (String(completion.actualRecoveryTime).trim() !== '') {
      payload.actualRecoveryTime = Number(completion.actualRecoveryTime);
    }
    const outcome = await finish.run(
      () => drillService.completeDrill(drill._id, payload),
      { onDone: () => { detail.refresh(); list.refresh(); } },
    );
    if (!outcome.ok) setFieldErrors(outcome.fieldErrors || {});
  };

  const runDelete = async () => {
    const outcome = await remove.run(
      () => drillService.deleteDrill(confirm._id),
      { onDone: () => list.refresh() },
    );
    if (outcome.ok) {
      if (selectedId === confirm._id) setSelectedId(null);
      setConfirm(null);
    }
    return outcome;
  };

  const simLabel = (sim) => {
    const name = sim.failedServiceId?.name || 'deleted service';
    return `${sim.scenarioName} — ${name}`;
  };

  /* GET /api/drills answers 403 for the viewer role, so the page says so
     instead of firing requests it knows will be refused. */
  if (!canWrite) {
    return (
      <div className="flex flex-col gap-[var(--s3)]">
        <PageHeader title="Recovery Drills" description="Worked recovery exercises, scored from recorded evidence." />
        <Panel title="Engineer access required">
          <EmptyState
            icon={ShieldCheck}
            title="Drills are not visible to viewers"
            message="The RESTOREX API limits recovery drills to engineer and admin accounts. Simulations, infrastructure and analytics stay readable for viewers."
            action={<Link to="/login" className="btn btn-primary btn-sm">Sign in as an engineer</Link>}
          />
        </Panel>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[var(--s3)]">
      <PageHeader
        title="Recovery Drills"
        description="Start a drill from a completed simulation, work the checklist, record the evidence, then close it out with the measured recovery time."
        badge={{ tone: 'info', label: `${list.data?.count ?? '—'} drills` }}
        actions={(
          <button type="button" className="btn btn-primary" onClick={() => setStartOpen(true)}>
            <Plus aria-hidden="true" size={15} /> Start a drill
          </button>
        )}
      />

      <SimulatedNotice />

      <div className="grid grid-cols-1 gap-[var(--s3)] lg:grid-cols-12">
        <Panel
          className="lg:col-span-5"
          title="Drill queue"
          hint="Newest first. Select one to work it."
          padded={false}
          actions={(
            <select
              className="input w-auto py-1.5 text-xs"
              aria-label="Filter drills by status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">All statuses</option>
              {Object.entries(DRILL_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          )}
          footer={list.data ? `${list.data.count} drill${list.data.count === 1 ? '' : 's'} returned by the API` : 'Loading drills…'}
        >
          {list.loading ? <LoadingState rows={4} />
            : list.error ? <div className="p-[var(--s3)]"><ErrorState message={list.error} onRetry={list.refresh} /></div>
            : drills.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title={statusFilter ? `No ${DRILL_STATUS_LABELS[statusFilter].toLowerCase()} drills` : 'No drills yet'}
                message="A drill needs a simulation that finished successfully, so run one in Simulations first."
                action={(
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStartOpen(true)}>
                    Start a drill
                  </button>
                )}
              />
            ) : (
              <ul className="max-h-[26rem] divide-y divide-line overflow-y-auto">
                {drills.map((row) => {
                  const sim = row.simulationId || {};
                  const on = row._id === selectedId;
                  const total = (row.checklistSteps || []).length;
                  const done = (row.checklistSteps || []).filter((s) => stepStatus(s) === 'completed').length;
                  return (
                    <li key={row._id}>
                      <button
                        type="button"
                        onClick={() => openDrill(row._id)}
                        aria-current={on}
                        className={`flex w-full flex-col gap-1.5 px-[var(--s3)] py-3 text-left transition-colors ${
                          on ? 'bg-brand/12' : 'hover:bg-elevated/60'
                        }`}
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-bold text-fog">
                              {sim.scenarioName || 'Simulation deleted'}
                            </span>
                            <span className="block truncate text-[0.7rem] text-faint">
                              {sim.failedServiceId?.name ? `on ${sim.failedServiceId.name}` : 'source simulation unavailable'}
                            </span>
                          </span>
                          <StatusBadge
                            tone={DRILL_STATUS_TONES[row.status] || 'info'}
                            label={DRILL_STATUS_LABELS[row.status] || row.status}
                            size="sm"
                          />
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 flex-1">
                            <ProgressBar
                              value={done}
                              max={total}
                              tone={failedCountOf(row) > 0 ? 'warn' : 'brand'}
                              showLabel={false}
                            />
                          </span>
                          <span className="shrink-0 text-[0.7rem] tabular-nums text-muted">
                            {done}/{total} · {formatScore(row.readinessScore)}
                          </span>
                        </span>
                        <span className="text-[0.65rem] uppercase tracking-[0.07em] text-faint">
                          {formatDateTime(row.startedAt)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
        </Panel>

        <Panel
          className="lg:col-span-7"
          accent
          title={drill ? 'Drill overview' : 'Select a drill'}
          hint={drill
            ? `${oneLine(drill.simulationId?.scenarioName || '') || 'Drill'} · status from PATCH /drills/:id`
            : 'The checklist, evidence and score open on the right.'}
          footer={drill ? SCORE_RUBRIC : 'Nothing selected.'}
        >
          {!drill ? (
            <EmptyState
              icon={Timer}
              title="No drill selected"
              message="Pick a drill from the queue. Everything you see here — RTO, RPO, checklist progress, readiness score — is stored by the API."
            />
          ) : detail.loading ? (
            <LoadingState rows={5} />
          ) : detail.error ? (
            <ErrorState message={detail.error} onRetry={detail.refresh} />
          ) : (
            <div className="flex flex-col gap-[var(--s2)]">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  tone={DRILL_STATUS_TONES[drill.status] || 'info'}
                  label={DRILL_STATUS_LABELS[drill.status] || drill.status}
                />
                {drill.checklistSource === 'custom' && (
                  <StatusBadge tone="info" label="Custom checklist" size="sm" dot={false} />
                )}
                {canDelete && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm ml-auto"
                    onClick={() => { setConfirm(drill); remove.clearError(); }}
                  >
                    <Trash2 aria-hidden="true" size={13} /> Delete drill
                  </button>
                )}
              </div>

              <ProgressBar
                value={doneCount}
                max={steps.length}
                tone={failedCount > 0 ? 'warn' : 'brand'}
                label="Checklist progress"
                valueLabel={`${doneCount} of ${steps.length} completed${failedCount ? `, ${failedCount} failed` : ''}`}
              />

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <Objective
                  label="RTO target"
                  value={formatMinutes(drill.rto)}
                  verdict={drill.scoreBreakdown?.rto?.result}
                />
                <Objective
                  label="Recovery measured"
                  value={drill.actualRecoveryTime != null
                    ? formatMinutes(drill.actualRecoveryTime)
                    : (drill.elapsedMinutes != null ? `${formatMinutes(drill.elapsedMinutes)} (wall clock)` : 'Not recorded')}
                />
                <Objective
                  label="RPO target"
                  value={formatMinutes(drill.rpo)}
                  verdict={drill.scoreBreakdown?.rpo?.result}
                />
                <Objective
                  label="Data loss"
                  value={drill.estimatedDataLoss != null ? formatMinutes(drill.estimatedDataLoss) : 'Not recorded'}
                />
                <Objective
                  label="Readiness score"
                  value={formatScore(drill.readinessScore)}
                  verdict={drill.scoreBreakdown?.provisional ? 'Provisional' : undefined}
                />
                <Objective
                  label="Steps failed"
                  value={String(failedCountOf(drill))}
                />
              </div>

              <p className="text-xs leading-relaxed text-muted">
                RTO and RPO were snapshotted from the failed service when this drill
                started, so re-scoring stays fair even if the service objectives are
                edited later. Started {formatDateTime(drill.startedAt)}
                {drill.completedAt ? ` · completed ${formatDateTime(drill.completedAt)}` : ''}.
              </p>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-[var(--s3)] lg:grid-cols-12">
        <Panel
          className="lg:col-span-7"
          title="Recovery checklist"
          hint={drill?.status === 'in_progress'
            ? 'Mark each step completed or failed, then save the whole list in one request.'
            : 'Closed drills keep their checklist for the record.'}
          footer={drill ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!dirty || saveSteps.pending || drill.status !== 'in_progress'}
                onClick={submitChecklist}
              >
                <Save aria-hidden="true" size={13} /> {saveSteps.pending ? 'Saving…' : 'Save checklist'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={!dirty || drill.status !== 'in_progress'}
                onClick={() => setDraftSteps((drill.checklistSteps || []).map(defaultStep))}
              >
                <RotateCcw aria-hidden="true" size={13} /> Discard changes
              </button>
              {dirty && <span className="text-[0.7rem] text-warn">Unsaved changes</span>}
              {drill.status !== 'in_progress' && (
                <span className="text-[0.7rem] text-faint">
                  The API only accepts checklist edits while a drill is in progress.
                </span>
              )}
            </div>
          ) : 'Select a drill to edit its checklist.'}
        >
          {!drill ? (
            <EmptyState icon={ClipboardCheck} title="No checklist to show" message="Select a drill from the queue above." />
          ) : draftSteps === null ? (
            <LoadingState rows={6} />
          ) : draftSteps.length === 0 ? (
            <EmptyState
              icon={TriangleAlert}
              title="This drill has no checklist steps"
              message="Older drills were created before the scenario catalogue existed. DELETE the drill and start a new one from the simulation to get the 6-step template."
            />
          ) : (
            <ol className="flex flex-col gap-2">
              {draftSteps.map((step, index) => {
                const locked = drill.status !== 'in_progress';
                return (
                  <li
                    key={`${index}-${step.label}`}
                    className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2.5 ${
                      step.status === 'completed' ? 'border-ok/30 bg-ok/8'
                        : step.status === 'failed' ? 'border-fail/35 bg-fail/8'
                        : 'border-line bg-elevated/40'
                    }`}
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand/15 text-[0.7rem] font-bold text-brand">
                      {index + 1}
                    </span>
                    <input
                      className={`input min-w-[12rem] flex-1 py-1.5 text-xs ${locked ? 'cursor-default' : ''}`}
                      value={step.label}
                      maxLength={200}
                      disabled={locked}
                      aria-label={`Step ${index + 1} label`}
                      onChange={(event) => setStepLabel(index, event.target.value)}
                    />
                    <div className="flex items-center gap-1.5">
                      <StepButton
                        active={step.status === 'completed'}
                        tone="ok"
                        label="Completed"
                        disabled={locked}
                        onClick={() => setStepStatus(index, step.status === 'completed' ? 'pending' : 'completed')}
                      />
                      <StepButton
                        active={step.status === 'failed'}
                        tone="fail"
                        label="Failed"
                        disabled={locked}
                        onClick={() => setStepStatus(index, step.status === 'failed' ? 'pending' : 'failed')}
                      />
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {saveSteps.error && <div className="mt-[var(--s2)]"><ErrorState message={saveSteps.error} compact /></div>}
        </Panel>

        <Panel
          className="lg:col-span-5"
          title="Recovery Readiness Score"
          hint="Scored from recorded evidence only — the rubric is never guessed at."
          actions={drill ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={recalc.pending}
              onClick={async () => {
                const outcome = await recalc.run(() => drillService.fetchScore(drill._id),
                  { onDone: (res) => { setScoreNote(res.note || ''); detail.refresh(); } });
                if (!outcome.ok) setScoreNote('');
              }}
            >
              <RotateCcw aria-hidden="true" size={13} /> {recalc.pending ? 'Working…' : 'Recalculate'}
            </button>
          ) : null}
          footer={scoreNote || 'GET /drills/:id/score re-runs the rubric against the saved evidence.'}
        >
          {!drill ? (
            <EmptyState icon={ShieldCheck} title="No score yet" message="Select a drill to see how its readiness score is built up." />
          ) : drill.scoreBreakdown ? (
            <div className="flex flex-col gap-[var(--s2)]">
              <ScoreBreakdown breakdown={drill.scoreBreakdown} />
              {drill.scoreBreakdown.missingEvidence?.length > 0 && (
                <div className="rounded-lg border border-warn/30 bg-warn/8 px-3 py-2.5">
                  <p className="text-[0.7rem] font-bold uppercase tracking-[0.07em] text-warn">Missing evidence</p>
                  <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4 text-[0.72rem] leading-snug text-fog">
                    {drill.scoreBreakdown.missingEvidence.map((line) => <li key={line}>{line}</li>)}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <EmptyState
              icon={TriangleAlert}
              title="Not scored yet"
              message="RESTOREX has no score for this drill because nothing has been recorded against it. Fill in the checklist and the evidence below — the score follows what you record."
            />
          )}
          {recalc.error && <div className="mt-[var(--s2)]"><ErrorState message={recalc.error} compact /></div>}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-[var(--s3)] lg:grid-cols-12">
        <div className="lg:col-span-7">
          {drill ? (
            <EvidenceForm
              drill={drill}
              pending={evidence.pending}
              error={evidence.error}
              fieldErrors={fieldErrors}
              onSubmit={async (payload) => {
                setFieldErrors({});
                const outcome = await evidence.run(
                  () => drillService.updateEvidence(drill._id, payload),
                  { onDone: () => detail.refresh() },
                );
                if (!outcome.ok) setFieldErrors(outcome.fieldErrors || {});
              }}
            />
          ) : (
            <Panel title="Recovery evidence" hint="What was actually verified during the exercise.">
              <EmptyState
                icon={FileText}
                title="No drill selected"
                message="Backup restoration, dependency verification and documentation are recorded per drill — the readiness score reads them, and inventing them is not an option."
              />
            </Panel>
          )}
        </div>

        <Panel
          className="lg:col-span-5"
          title="Close out the drill"
          hint="Completing it scores the drill and locks the checklist."
          footer="Leaving the recovery time blank lets the API measure the drill’s own wall clock (started → completed)."
        >
          {!drill ? (
            <EmptyState icon={Play} title="Nothing to complete" message="Select an in-progress drill." />
          ) : drill.status !== 'in_progress' ? (
            <div className="flex flex-col gap-3">
              <p className="text-xs leading-relaxed text-muted">
                This drill is already <strong className="text-fog">{DRILL_STATUS_LABELS[drill.status] || drill.status}</strong>,
                so it cannot be completed again. Its report is ready in Reports.
              </p>
              <Link to="/reports" className="btn btn-ghost btn-sm self-start">
                <FileText aria-hidden="true" size={14} /> Open Reports
              </Link>
            </div>
          ) : (
            <form
              className="flex flex-col gap-[var(--s2)]"
              onSubmit={(event) => { event.preventDefault(); submitComplete(); }}
            >
              <Field
                label="Actual recovery time (minutes)"
                htmlFor="drill-art"
                hint="Optional. What the service actually took to come back — this decides the RTO verdict."
                error={fieldErrors.actualRecoveryTime}
              >
                <input
                  id="drill-art"
                  className={inputClass(fieldErrors.actualRecoveryTime)}
                  type="number"
                  min="0"
                  max="43200"
                  step="1"
                  inputMode="numeric"
                  placeholder={drill.rto != null ? `Target is ${drill.rto}` : ''}
                  value={completion.actualRecoveryTime}
                  onChange={(event) => setCompletion((c) => ({ ...c, actualRecoveryTime: event.target.value }))}
                />
              </Field>

              <Field
                label="Estimated data loss (minutes)"
                htmlFor="drill-adl"
                required
                hint="How much of the RPO budget was actually lost. Required by POST /drills/:id/complete."
                error={fieldErrors.estimatedDataLoss}
              >
                <input
                  id="drill-adl"
                  className={inputClass(fieldErrors.estimatedDataLoss)}
                  type="number"
                  min="0"
                  max="43200"
                  step="1"
                  inputMode="numeric"
                  placeholder={drill.rpo != null ? `Target is ${drill.rpo}` : ''}
                  value={completion.estimatedDataLoss}
                  onChange={(event) => setCompletion((c) => ({ ...c, estimatedDataLoss: event.target.value }))}
                />
              </Field>

              {finish.error && <ErrorState message={finish.error} compact />}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={finish.pending || completion.estimatedDataLoss === ''}
                  onClick={submitComplete}
                >
                  <Play aria-hidden="true" size={15} />
                  {finish.pending ? 'Completing…' : 'Complete drill'}
                </button>
                {drill && (
                  <span className="text-[0.7rem] leading-snug text-faint">
                    {steps.length - doneCount - failedCount} step{steps.length - doneCount - failedCount === 1 ? '' : 's'}{' '}
                    still pending — the checklist is saved with whatever you marked.
                  </span>
                )}
              </div>
            </form>
          )}
        </Panel>
      </div>

      <StartDrillModal
        open={startOpen}
        simulations={completedSims}
        simsLoading={sims.loading}
        values={startPick}
        pending={start.pending}
        error={start.error}
        fieldErrors={fieldErrors}
        onChange={(patch) => setStartPick((p) => ({ ...p, ...patch }))}
        onSubmit={submitStart}
        onClose={() => setStartOpen(false)}
        simLabel={simLabel}
      />

      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete drill"
        message={confirm
          ? `“${oneLine(confirm.simulationId?.scenarioName || 'this drill')}” will be removed, along with its checklist, evidence and readiness score. Completed drills stay in Reports until you delete them here.`
          : ''}
        confirmLabel="Delete drill"
        pending={remove.pending}
        error={remove.error}
        onConfirm={runDelete}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

/* ---- checklist step helpers ----------------------------------------------
   The API stores `{ label, completed, status }` and older drills only have the
   boolean, so both readers below keep legacy rows readable. */
function stepStatus(step) {
  if (!step) return 'pending';
  if (step.status) return step.status;
  return step.completed ? 'completed' : 'pending';
}

/** Local editing shape: label + status, plus the original completed flag. */
function defaultStep(step) {
  return {
    label: step?.label || '',
    status: stepStatus(step),
    _original: stepStatus(step),
  };
}

/** Counted from the saved document (the queue rows have no local draft). */
function failedCountOf(doc) {
  return (doc?.checklistSteps || []).filter((s) => stepStatus(s) === 'failed').length;
}

/** One RTO/RPO/score tile in the drill overview grid. */
const OBJECTIVE_VERDICT_CLASS = {
  ok: 'text-ok',
  fail: 'text-fail',
  info: 'text-muted',
  warn: 'text-warn',
};

function Objective({ label, value, verdict }) {
  const verdictClass = OBJECTIVE_VERDICT_CLASS[OBJECTIVE_TONES[verdict]] || 'text-muted';
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-[var(--s2)]">
      <p className="text-[0.68rem] font-medium uppercase tracking-wide text-faint">{label}</p>
      <p className="mt-1 text-base font-semibold tabular-nums text-fog">{value}</p>
      {verdict && (
        <p className={`mt-0.5 text-[0.68rem] font-medium ${verdictClass}`}>{verdict}</p>
      )}
    </div>
  );
}

/** Completed / Failed toggle for one checklist row. */
function StepButton({ active, tone, label, disabled, onClick }) {
  const activeClass = tone === 'ok'
    ? 'border-ok/60 bg-ok/10 text-ok'
    : 'border-fail/60 bg-fail/10 text-fail';
  return (
    <button
      type="button"
      className={`rounded-lg border px-2 py-1 text-[0.68rem] font-medium transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-40 ${
        active ? activeClass : 'border-white/10 text-muted hover:border-white/25 hover:text-fog'
      }`}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

/* ---- start-a-drill dialog ------------------------------------------------ */
function StartDrillModal({
  open, simulations, simsLoading, values, pending, error, fieldErrors,
  onChange, onSubmit, onClose, simLabel,
}) {
  return (
    <Modal
      open={open}
      title="Start a recovery drill"
      description="A drill copies the failed service, its RTO and RPO, and a checklist from the scenario template."
      onClose={pending ? undefined : onClose}
      size="md"
      footer={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={pending}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={onSubmit} disabled={pending || !values.simulationId}>
            <Play aria-hidden="true" size={15} />
            {pending ? 'Starting…' : 'Start drill'}
          </button>
        </>
      )}
    >
      <div className="flex flex-col gap-[var(--s2)]">
        <Field
          label="Simulation to drill against"
          htmlFor="drill-simulation"
          required
          hint={simulations.length
            ? `${simulations.length} completed simulation${simulations.length === 1 ? '' : 's'} available.`
            : undefined}
          error={fieldErrors.simulationId}
        >
          <select
            id="drill-simulation"
            className={inputClass(Boolean(fieldErrors.simulationId))}
            value={values.simulationId}
            disabled={pending || simsLoading}
            onChange={(event) => onChange({ simulationId: event.target.value })}
          >
            <option value="">{simsLoading ? 'Loading simulations…' : 'Select a completed simulation'}</option>
            {simulations.map((sim) => (
              <option key={sim._id} value={sim._id}>
                {`${simLabel(sim)} · ${formatDateTime(sim.createdAt)}`}
              </option>
            ))}
          </select>
        </Field>

        {!simsLoading && simulations.length === 0 && (
          <p className="rounded-lg border border-warn/35 bg-warn/10 px-3 py-2 text-xs text-warn">
            No completed simulations yet — run one on the Failure Simulations page first, because a
            drill is always measured against a real blast radius.
          </p>
        )}

        <Field
          label="Custom checklist (optional)"
          htmlFor="drill-steps"
          hint="One step per line, 3–200 characters, up to 30 lines. Leave blank to use the scenario template the API returns."
          error={fieldErrors.checklistSteps}
        >
          <textarea
            id="drill-steps"
            className={`${inputClass(Boolean(fieldErrors.checklistSteps))} min-h-[8rem] resize-y font-mono text-xs`}
            placeholder={'Verify the snapshot timestamp\nRestore the replica and confirm data integrity'}
            value={values.customSteps}
            maxLength={6000}
            disabled={pending}
            onChange={(event) => onChange({ customSteps: event.target.value })}
          />
        </Field>

        {error && <ErrorState message={error} compact />}
      </div>
    </Modal>
  );
}

/* ---- recovery evidence ---------------------------------------------------
   These three blocks are the only thing the readiness score is allowed to read
   besides the checklist, so the form records exactly what was verified. */
const DOC_FIELDS = {
  summary: {
    label: 'Summary',
    hint: 'What failed, what was done, what the outcome was. 5 points.',
    placeholder: 'Simulated database outage in the eu-west replica…',
  },
  actionsLog: {
    label: 'Actions log',
    hint: 'The ordered actions taken, with times where you have them. 5 points.',
    placeholder: 'T+0 alert fired · T+6 replica promoted · T+22 health checks green',
  },
  lessonsLearned: {
    label: 'Lessons learned',
    hint: 'What to change before the next exercise. 5 points.',
    placeholder: 'Restore runbook assumes a snapshot name that no longer exists…',
  },
};

function evidenceFrom(drill) {
  const ev = drill?.recoveryEvidence || {};
  return {
    restored: Boolean(ev.backupVerification?.restored),
    integrityVerified: Boolean(ev.backupVerification?.integrityVerified),
    backupRef: ev.backupVerification?.backupRef || '',
    deps: (ev.dependencyVerifications || []).map((d) => ({
      serviceName: d.serviceName || '',
      status: d.status || 'not_verified',
      note: d.note || '',
    })),
    docs: {
      summary: ev.documentation?.summary || '',
      actionsLog: ev.documentation?.actionsLog || '',
      lessonsLearned: ev.documentation?.lessonsLearned || '',
    },
  };
}

function EvidenceForm({ drill, pending, error, fieldErrors, onSubmit }) {
  const [state, setState] = useState(() => evidenceFrom(drill));
  useEffect(() => setState(evidenceFrom(drill)), [drill?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* the drill's own blast radius — these are the services worth verifying */
  const candidates = (drill?.simulationId?.affectedServices || []).map((a) => a.name);
  const listed = state.deps.map((d) => d.serviceName.trim().toLowerCase());
  const quick = candidates.filter((n) => n && !listed.includes(n.toLowerCase()));

  const set = (patch) => setState((s) => ({ ...s, ...patch }));
  const setDoc = (key, value) => setState((s) => ({ ...s, docs: { ...s.docs, [key]: value } }));
  const setDep = (i, patch) => setState((s) => ({
    ...s, deps: s.deps.map((d, j) => (j === i ? { ...d, ...patch } : d)),
  }));
  const addDep = (name = '') => setState((s) => ({
    ...s, deps: [...s.deps, { serviceName: name, status: 'not_verified', note: '' }],
  }));
  const dropDep = (i) => setState((s) => ({ ...s, deps: s.deps.filter((_, j) => j !== i) }));

  const save = () => onSubmit({
    backupVerification: {
      restored: state.restored,
      integrityVerified: state.integrityVerified,
      backupRef: state.backupRef.trim(),
    },
    dependencyVerifications: state.deps
      .filter((d) => d.serviceName.trim())
      .map((d) => ({ serviceName: d.serviceName.trim().slice(0, 120), status: d.status, note: d.note.trim() })),
    documentation: {
      summary: state.docs.summary,
      actionsLog: state.docs.actionsLog,
      lessonsLearned: state.docs.lessonsLearned,
    },
  });

  return (
    <Panel
      title="Recovery evidence"
      hint="What was actually verified during the exercise. The score only credits what is recorded here."
      footer={(
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[0.7rem] leading-snug text-faint">
            Nothing is filled in for you — blank evidence scores blank, which is the honest result.
          </span>
          <button type="button" className="btn btn-primary btn-sm" disabled={pending} onClick={save}>
            <Save aria-hidden="true" size={14} />
            {pending ? 'Saving…' : 'Save evidence'}
          </button>
        </div>
      )}
    >
      <div className="flex flex-col gap-[var(--s3)]">
        <fieldset className="flex flex-col gap-2" disabled={pending}>
          <legend className="mb-1 text-[0.68rem] font-semibold uppercase tracking-wide text-faint">
            Backup restoration
          </legend>
          <label className="flex items-start gap-2 text-sm text-fog">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
              checked={state.restored}
              onChange={(event) => set({ restored: event.target.checked })}
            />
            Backup was restored in the exercise
          </label>
          <label className="flex items-start gap-2 text-sm text-fog">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
              checked={state.integrityVerified}
              onChange={(event) => set({ integrityVerified: event.target.checked })}
            />
            Restored data passed an integrity check
          </label>
          <Field
            label="Backup reference"
            htmlFor="backup-ref"
            hint="Snapshot, replica or WAL archive name — 200 characters max."
            error={fieldErrors['recoveryEvidence.backupVerification.backupRef']}
          >
            <input
              id="backup-ref"
              className={inputClass(Boolean(fieldErrors['recoveryEvidence.backupVerification.backupRef']))}
              placeholder="simulated-nightly-snapshot-2026-12-20"
              maxLength={200}
              value={state.backupRef}
              onChange={(event) => set({ backupRef: event.target.value })}
            />
          </Field>
        </fieldset>

        <fieldset className="flex flex-col gap-2" disabled={pending}>
          <legend className="mb-1 text-[0.68rem] font-semibold uppercase tracking-wide text-faint">
            Dependency verification
          </legend>
          {state.deps.length === 0 && (
            <p className="text-xs text-muted">
              No dependents recorded yet. Each dependent you checked is worth 4 points, up to 20 —
              an unverified dependency is reported as missing evidence, not as a pass.
            </p>
          )}
          {state.deps.map((dep, index) => (
            <div key={index} className="flex flex-wrap items-start gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-[var(--s2)]">
              <input
                className="input min-w-[10rem] flex-1 py-1.5 text-xs"
                placeholder="Dependent service"
                aria-label={`Dependent ${index + 1} name`}
                maxLength={120}
                value={dep.serviceName}
                onChange={(event) => setDep(index, { serviceName: event.target.value })}
              />
              <select
                className="input w-auto py-1.5 text-xs"
                aria-label={`Dependent ${index + 1} status`}
                value={dep.status}
                onChange={(event) => setDep(index, { status: event.target.value })}
              >
                {DEP_VERIFICATION_OPTIONS.map((value) => (
                  <option key={value} value={value}>{DEP_VERIFICATION_LABELS[value]}</option>
                ))}
              </select>
              <input
                className="input min-w-[12rem] flex-[1.4] py-1.5 text-xs"
                placeholder="What was checked (optional)"
                aria-label={`Dependent ${index + 1} note`}
                maxLength={300}
                value={dep.note}
                onChange={(event) => setDep(index, { note: event.target.value })}
              />
              <button
                type="button"
                className="icon-btn icon-btn-danger"
                aria-label={`Remove dependent ${index + 1}`}
                onClick={() => dropDep(index)}
              >
                <Trash2 aria-hidden="true" size={15} />
              </button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => addDep()}>
              <Plus aria-hidden="true" size={14} /> Add dependent
            </button>
            {quick.slice(0, 4).map((name) => (
              <button
                key={name}
                type="button"
                className="rounded-full border border-line px-2 py-1 text-[0.68rem] text-muted transition-colors hover:border-brand/50 hover:text-fog"
                onClick={() => addDep(name)}
              >
                + {name}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-[var(--s2)]" disabled={pending}>
          <legend className="mb-1 text-[0.68rem] font-semibold uppercase tracking-wide text-faint">
            Recovery documentation
          </legend>
          {Object.entries(DOC_FIELDS).map(([key, cfg]) => (
            <Field
              key={key}
              label={cfg.label}
              htmlFor={`doc-${key}`}
              hint={cfg.hint}
              error={fieldErrors[`recoveryEvidence.documentation.${key}`]}
            >
              <textarea
                id={`doc-${key}`}
                className={`${inputClass(Boolean(fieldErrors[`recoveryEvidence.documentation.${key}`]))} min-h-[4.5rem] resize-y text-xs`}
                placeholder={cfg.placeholder}
                maxLength={4000}
                value={state.docs[key]}
                onChange={(event) => setDoc(key, event.target.value)}
              />
            </Field>
          ))}
        </fieldset>

        {error && <ErrorState message={error} compact />}
      </div>
    </Panel>
  );
}
