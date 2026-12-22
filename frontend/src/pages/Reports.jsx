/**
 * pages/Reports.jsx — printable records for management.
 * Two report kinds: a recovery drill summary (GET /drills/:id/report, which the
 * API refuses with 409 until the drill is closed out) and a simulation detail
 * (GET /simulations/:id/impact). "Export report as PDF" calls window.print();
 * the print stylesheet in index.css then renders only .print-sheet on plain
 * white A4, so no PDF library and no second copy of the content is needed.
 * Every figure on the sheet comes from the API — including the disclaimer,
 * which the drill report supplies itself.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ClipboardCheck, FileText, Printer, ShieldCheck, TriangleAlert, Zap,
} from 'lucide-react';
import PageHeader from '../components/PageHeader.jsx';
import Panel from '../components/Panel.jsx';
import LoadingState from '../components/LoadingState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import EmptyState from '../components/EmptyState.jsx';
import SimulatedNotice from '../components/SimulatedNotice.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../hooks/useAuth.jsx';
import * as drillService from '../services/drill.service.js';
import * as simulationService from '../services/simulation.service.js';
import {
  DRILL_STATUS_LABELS, OBJECTIVE_TONES, SCORE_RUBRIC, SEVERITY_LABELS, SEVERITY_TONES,
  SERVICE_TYPE_LABELS, STEP_STATUS_LABELS, scoreTone,
} from '../utils/constants.js';
import {
  DASH, formatDateTime, formatMinutes, formatScore, oneLine, shortId,
} from '../utils/format.js';

/** Verdict strings come from the API as the three upper-case phrases. */
function verdictTone(verdict) {
  const v = String(verdict || '');
  if (v.startsWith('OBJECTIVES MET')) return 'ok';
  if (v.startsWith('PARTIAL')) return 'warn';
  if (v.startsWith('OBJECTIVES MISSED')) return 'fail';
  return 'info';
}

const REPORT_KINDS = [
  { key: 'drill', label: 'Drill summary', icon: ClipboardCheck },
  { key: 'simulation', label: 'Simulation detail', icon: Zap },
];

const DRILL_SHEET_BLOCKS = [
  { title: 'Verdict and readiness score', detail: 'the score out of 100 with the points the API awarded per category' },
  { title: 'RTO and RPO', detail: 'target against actual recovery time, with the minute delta on each side' },
  { title: 'Checklist outcome', detail: 'every step with completed, failed or pending, and where the checklist came from' },
  { title: 'Score audit trail', detail: 'the exact awarded and deducted lines the rubric used for every category' },
];

const SIM_SHEET_BLOCKS = [
  { title: 'Run details', detail: 'scenario, the service that was failed, severity and run time' },
  { title: 'Blast-radius summary', detail: 'direct and indirect counts, tiers touched, and the estimated data loss' },
  { title: 'Directly affected services', detail: 'each dependent service with its type, tier and path' },
  { title: 'Indirectly affected services', detail: 'second-order dependencies with the chain that reaches them' },
];

/** Small label/value row used all over the printable sheet. */
function Field({ label, children }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[0.65rem] font-semibold uppercase tracking-wide text-faint print-band">{label}</span>
      <span className="text-sm text-fog">{children}</span>
    </div>
  );
}

/** Section heading on the sheet; prints as a black underlined h2. */
function SheetSection({ children }) {
  return <h2 className="mt-[var(--s3)] mb-[var(--s2)] text-xs font-semibold uppercase tracking-wide text-muted">{children}</h2>;
}

/** Text colours for the score / step tones (index.css has no 'info' token). */
const TONE_TEXT = {
  ok: 'text-ok', warn: 'text-warn', fail: 'text-fail', crit: 'text-crit', info: 'text-muted',
};

const STEP_STATUS_TEXT = {
  completed: 'text-ok', failed: 'text-fail', pending: 'text-muted',
};

/** 'Target 30 min · actual 42 min · 12 min over' for an RTO/RPO comparison. */
function DeltaText({ result }) {
  const r = result || {};
  if (r.delta == null) {
    return <span className="text-faint">{r.within === undefined ? 'Not recorded' : 'No target set'}</span>;
  }
  const over = r.delta > 0;
  return (
    <span className={r.within ? 'text-ok' : 'text-fail'}>
      {r.within
        ? `Within target — ${formatMinutes(Math.abs(r.delta))} to spare`
        : `Overshot by ${formatMinutes(r.delta)}`}
    </span>
  );
}

export default function Reports() {
  const { canWrite, user } = useAuth();
  const [mode, setMode] = useState('drill');
  const [drillId, setDrillId] = useState('');
  const [simId, setSimId] = useState('');

  // the drill report endpoint is engineer/admin, so viewers get the reason, not a 403
  const drills = useApi(
    () => (canWrite ? drillService.listDrills() : Promise.resolve(null)),
    [canWrite],
  );
  const sims = useApi(() => simulationService.listSimulations(), []);
  const report = useApi(
    () => (mode === 'drill' && drillId ? drillService.fetchReport(drillId) : Promise.resolve(null)),
    [mode, drillId],
  );
  const impact = useApi(
    () => (mode === 'simulation' && simId ? simulationService.getSimulationImpact(simId) : Promise.resolve(null)),
    [mode, simId],
  );

  const payload = report.data?.report || null;
  // GET /simulations/:id/impact returns the run, the blast-radius summary and
  // the two affected lists in one object — no second request needed
  const blast = impact.data || null;
  const completedDrills = (drills.data?.drills || []).filter((d) => d.completedAt);
  const printable = mode === 'drill' ? Boolean(payload) : Boolean(blast);

  return (
    <div className="flex flex-col gap-[var(--s3)]">
      <PageHeader
        title="Reports"
        description="Recovery drill summaries and simulation details, laid out for A4. Export prints the sheet below and nothing else."
        badge={{
          tone: 'info',
          label: `${completedDrills.length} drill report${completedDrills.length === 1 ? '' : 's'} · ${sims.data?.count ?? '—'} simulation${sims.data?.count === 1 ? '' : 's'}`,
        }}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!printable}
              onClick={() => window.print()}
              title={printable ? 'Print or save the selected report as PDF' : 'Select a report first'}
            >
              <Printer aria-hidden="true" size={15} /> Export report as PDF
            </button>
          </div>
        )}
      />

      <SimulatedNotice />

      {!canWrite && (
        <Panel title="Drill reports need engineer access">
          <EmptyState
            icon={ShieldCheck}
            title={`Signed in as ${user?.role || 'viewer'}`}
            message="Simulation detail reports are available to every signed-in account. Drill summaries are read from an engineer-only endpoint, so they stay hidden for viewers."
            action={<Link to="/login" className="btn btn-primary btn-sm">Switch account</Link>}
          />
        </Panel>
      )}

      <div className="grid grid-cols-1 gap-[var(--s3)] lg:grid-cols-12 no-print">
        <Panel
          className="lg:col-span-5"
          title="Choose a report"
          hint="Reports are generated on request from the saved records — nothing is cached here."
        >
          <div className="flex flex-col gap-[var(--s2)]">
            <div className="flex gap-1.5 rounded-lg border border-line bg-white/[0.02] p-1" role="tablist" aria-label="Report kind">
              {REPORT_KINDS.map((kind) => (
                <button
                  key={kind.key}
                  type="button"
                  role="tab"
                  aria-selected={mode === kind.key}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                    mode === kind.key ? 'bg-brand/15 text-fog' : 'text-muted hover:text-fog'
                  }`}
                  onClick={() => setMode(kind.key)}
                >
                  <kind.icon aria-hidden="true" size={14} />
                  {kind.label}
                </button>
              ))}
            </div>

            {mode === 'drill' ? (
              <>
                <label className="flex flex-col gap-1.5" htmlFor="report-drill">
                  <span className="text-xs font-medium text-muted">Closed recovery drill</span>
                  <select
                    id="report-drill"
                    className="input"
                    value={drillId}
                    onChange={(e) => setDrillId(e.target.value)}
                    disabled={drills.loading || completedDrills.length === 0}
                  >
                    <option value="">
                      {drills.loading ? 'Loading drills…' : 'Select a completed drill'}
                    </option>
                    {completedDrills.map((d) => (
                      <option key={d._id} value={d._id}>
                        {(d.simulationId?.scenarioName || 'Drill')} · {formatDateTime(d.completedAt)}
                        {typeof d.readinessScore === 'number' ? ` · ${formatScore(d.readinessScore)}` : ' · unscored'}
                      </option>
                    ))}
                  </select>
                </label>
                {drills.data && completedDrills.length === 0 && (
                  <p className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">
                    <TriangleAlert aria-hidden="true" size={14} className="mt-px shrink-0" />
                    No closed drills yet. The API only produces a summary once a drill is completed — finish one on the Recovery Drills page.
                  </p>
                )}
              </>
            ) : (
              <>
                <label className="flex flex-col gap-1.5" htmlFor="report-sim">
                  <span className="text-xs font-medium text-muted">Failure simulation</span>
                  <select
                    id="report-sim"
                    className="input"
                    value={simId}
                    onChange={(e) => setSimId(e.target.value)}
                    disabled={sims.loading || (sims.data?.simulations || []).length === 0}
                  >
                    <option value="">
                      {sims.loading ? 'Loading simulations…' : 'Select a simulation run'}
                    </option>
                    {(sims.data?.simulations || []).map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.scenarioName} · {formatDateTime(s.createdAt)}
                      </option>
                    ))}
                  </select>
                </label>
                {sims.data && (sims.data.simulations || []).length === 0 && (
                  <p className="flex items-start gap-2 rounded-lg border border-line bg-white/[0.02] px-3 py-2 text-xs text-muted">
                    <Zap aria-hidden="true" size={14} className="mt-px shrink-0" />
                    No simulations recorded yet. Run one on the Failure Simulations page.
                  </p>
                )}
              </>
            )}
          </div>
        </Panel>

        <Panel
          className="lg:col-span-7"
          title="What the exported sheet holds"
          hint="Both layouts are rendered from saved records at the moment you print."
        >          <ul className="flex flex-col gap-2 text-xs text-muted">
            {(mode === 'drill' ? DRILL_SHEET_BLOCKS : SIM_SHEET_BLOCKS).map((block) => (
              <li key={block.title} className="flex items-start gap-2">
                <FileText aria-hidden="true" size={13} className="mt-0.5 shrink-0 text-brand" />
                <span>
                  <span className="font-medium text-fog">{block.title}</span>
                  {' — '}{block.detail}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-[var(--s2)] border-t border-line pt-[var(--s2)] text-[0.7rem] text-faint">
            Export uses the browser print dialog: choose “Save as PDF” as the destination for a
            file, or a printer for paper. Only the sheet is sent — the rest of the app is marked
            no-print and the sheet is re-styled for white A4.
          </p>
        </Panel>
      </div>

      {mode === 'drill'
        ? <DrillSheet api={report} payload={payload} drills={completedDrills} canWrite={canWrite} />
        : <SimulationSheet api={impact} sheet={blast} />}
    </div>
  );
}

/** The white A4 sheet. On screen it sits in a card; in print it is the page. */
function SheetFrame({ children }) {
  return (
    <article className="print-sheet on-screen card overflow-hidden p-[var(--s3)] sm:p-[var(--s4)]">
      {children}
    </article>
  );
}

/** Header block shared by both sheets: title, small-print meta, disclaimer band. */
function SheetHeader({ title, meta, disclaimer }) {
  return (
    <header className="border-b border-line pb-[var(--s2)]">
      <p className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-brand">
        RESTOREX · Disaster Recovery Intelligence
      </p>
      <h1 className="mt-1 text-xl font-semibold text-fog">{title}</h1>
      <dl className="mt-[var(--s2)] grid grid-cols-2 gap-x-[var(--s3)] gap-y-1.5 text-xs sm:grid-cols-3">
        {meta.map((m) => (
          <div key={m.label} className="flex flex-col">
            <dt className="text-[0.65rem] uppercase tracking-wide text-faint">{m.label}</dt>
            <dd className="text-muted">{m.value}</dd>
          </div>
        ))}
      </dl>
      <p className="print-band mt-[var(--s2)] rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[0.7rem] leading-relaxed text-warn">
        {disclaimer}
      </p>
    </header>
  );
}

/** GET /drills/:id/report, laid out for A4. */
function DrillSheet({ api, payload, drills, canWrite }) {
  if (!canWrite) return null; // the engineer notice above already explains why

  if (!api.loading && !payload) {
    return (
      <SheetFrame>
        {drills.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No drill summary to print"
            message="Reports are generated from closed drills. Complete a drill on the Recovery Drills page, then come back."
            action={<Link to="/drills" className="btn btn-ghost btn-sm">Open Recovery Drills</Link>}
          />
        ) : (
          <ErrorState
            message={oneLine(api.error) || 'The drill report endpoint did not respond.'}
            onRetry={api.refresh}
          />
        )}
      </SheetFrame>
    );
  }

  if (!payload) {
    return (
      <SheetFrame>
        <LoadingState label="Building the drill summary…" />
      </SheetFrame>
    );
  }

  const breakdown = payload.readinessScoreBreakdown || null;
  const recovery = payload.recovery || { rto: {} };
  const dataLoss = payload.dataLoss || { rpo: {} };
  const checklist = payload.checklist || { total: 0, completed: 0, failed: 0, pending: 0, steps: [] };

  return (
    <SheetFrame>
      <SheetHeader
        title={payload.title}
        disclaimer={payload.disclaimer}
        meta={[
          { label: 'Drill', value: `#${shortId(payload.drillId)}` },
          { label: 'Status', value: DRILL_STATUS_LABELS[payload.status] || payload.status },
          { label: 'Environment', value: 'Simulated exercise (no live infrastructure)' },
          { label: 'Service', value: payload.service ? `${payload.service.name} (${SERVICE_TYPE_LABELS[payload.service.type] || payload.service.type})` : 'Service deleted' },
          { label: 'Scenario', value: payload.scenario?.label || payload.simulation?.scenarioName || 'Not recorded' },
          { label: 'Generated', value: formatDateTime(new Date()) },
        ]}
      />

      <div className="avoid-break mt-[var(--s3)] grid grid-cols-1 gap-[var(--s2)] sm:grid-cols-3">
        <Field label="Verdict">
          <StatusBadge tone={verdictTone(payload.verdict)} label={payload.verdict} />
        </Field>
        <Field label="Recovery readiness score">
          <span className={`text-lg font-semibold ${TONE_TEXT[scoreTone(payload.readinessScore)] || 'text-fog'}`}>
            {formatScore(payload.readinessScore)}
          </span>
          {breakdown?.provisional && (
            <span className="ml-2 text-[0.7rem] font-medium text-warn">provisional</span>
          )}
        </Field>
        <Field label="Objectives">
          <span className="flex flex-wrap items-center gap-1.5">
            <StatusBadge size="sm" tone={OBJECTIVE_TONES[payload.objectives?.rto] || 'info'} label={`RTO ${payload.objectives?.rto || 'Not recorded'}`} />
            <StatusBadge size="sm" tone={OBJECTIVE_TONES[payload.objectives?.rpo] || 'info'} label={`RPO ${payload.objectives?.rpo || 'Not recorded'}`} />
          </span>
        </Field>
      </div>
      <p className="mt-[var(--s2)] text-[0.7rem] leading-relaxed text-faint">{SCORE_RUBRIC}</p>

      {breakdown?.categories?.length > 0 && (
        <>
          <SheetSection>Score audit trail</SheetSection>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className="border-b border-line pb-1.5 text-left font-semibold text-muted">Category</th>
                <th className="border-b border-line pb-1.5 text-right font-semibold text-muted">Points</th>
                <th className="border-b border-line pb-1.5 text-left font-semibold text-muted">Why</th>
              </tr>
            </thead>
            <tbody>
              {breakdown.categories.map((cat) => (
                <tr key={cat.key} className="align-top">
                  <td className="border-b border-line py-1.5 pr-2 font-medium text-fog">{cat.label}</td>
                  <td className="border-b border-line py-1.5 pr-2 text-right tabular-nums text-fog">
                    {cat.points} / {cat.maxPoints}
                  </td>
                  <td className="border-b border-line py-1.5 text-muted">
                    {cat.awarded.length === 0 && cat.deducted.length === 0 && '—'}
                    {cat.awarded.map((line) => (
                      <p key={`a-${line}`} className="text-ok">{line}</p>
                    ))}
                    {cat.deducted.map((line) => (
                      <p key={`d-${line}`} className="text-warn">{line}</p>
                    ))}
                  </td>
                </tr>
              ))}
              <tr>
                <td className="py-1.5 pr-2 font-semibold text-fog">Total</td>
                <td className="py-1.5 pr-2 text-right font-semibold tabular-nums text-fog">
                  {breakdown.total} / {breakdown.maxTotal}
                </td>
                <td className="py-1.5 text-faint">
                  {breakdown.missingEvidence?.length
                    ? `Missing evidence: ${breakdown.missingEvidence.join('; ')}`
                    : 'All rubric inputs were recorded.'}
                </td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      <SheetSection>Recovery timing and data loss</SheetSection>
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className="border-b border-line pb-1.5 text-left font-semibold text-muted">Measure</th>
            <th className="border-b border-line pb-1.5 text-left font-semibold text-muted">Value</th>
            <th className="border-b border-line pb-1.5 text-left font-semibold text-muted">Against target</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border-b border-line py-1.5 pr-2 text-fog">Drill started</td>
            <td className="border-b border-line py-1.5 pr-2 text-muted">{formatDateTime(recovery.startedAt)}</td>
            <td className="border-b border-line py-1.5 text-faint">—</td>
          </tr>
          <tr>
            <td className="border-b border-line py-1.5 pr-2 text-fog">Drill closed</td>
            <td className="border-b border-line py-1.5 pr-2 text-muted">{formatDateTime(recovery.completedAt)}</td>
            <td className="border-b border-line py-1.5 text-faint">
              {recovery.elapsedMinutes == null ? DASH : `${formatMinutes(recovery.elapsedMinutes)} wall clock`}
            </td>
          </tr>
          <tr>
            <td className="border-b border-line py-1.5 pr-2 text-fog">Recovery time vs RTO</td>
            <td className="border-b border-line py-1.5 pr-2 text-muted">
              {recovery.rto.actual == null ? 'Not recorded' : formatMinutes(recovery.rto.actual)}
              {recovery.rto.target != null ? ` against ${formatMinutes(recovery.rto.target)}` : ''}
            </td>
            <td className="border-b border-line py-1.5">
              <DeltaText result={recovery.rto} />
            </td>
          </tr>
          <tr>
            <td className="border-b border-line py-1.5 pr-2 text-fog">Simulated data loss vs RPO</td>
            <td className="border-b border-line py-1.5 pr-2 text-muted">
              {dataLoss.rpo.actual == null ? 'Not recorded' : formatMinutes(dataLoss.rpo.actual)}
              {dataLoss.rpo.target != null ? ` against ${formatMinutes(dataLoss.rpo.target)}` : ''}
            </td>
            <td className="border-b border-line py-1.5">
              <DeltaText result={dataLoss.rpo} />
            </td>
          </tr>
        </tbody>
      </table>

      <SheetSection>
        {`Recovery checklist — ${checklist.completed}/${checklist.total} completed`}
      </SheetSection>
      {checklist.total === 0 ? (
        <p className="text-xs text-muted">No checklist was attached to this drill, so no step evidence was recorded.</p>
      ) : (
        <>
          <p className="mb-[var(--s2)] text-[0.7rem] text-faint">
            Source:{' '}
            {checklist.source === 'custom'
              ? 'written by the engineer'
              : checklist.source === 'template'
                ? 'generated from the failure scenario'
                : 'not recorded'} ·
            {' '}{checklist.completed} completed · {checklist.failed} failed · {checklist.pending} pending
          </p>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className="w-8 border-b border-line pb-1.5 text-left font-semibold text-muted">#</th>
                <th className="border-b border-line pb-1.5 text-left font-semibold text-muted">Step</th>
                <th className="w-28 border-b border-line pb-1.5 text-left font-semibold text-muted">Outcome</th>
              </tr>
            </thead>
            <tbody>
              {checklist.steps.map((step, index) => (
                <tr key={`${step.label}-${index}`} className="align-top avoid-break">
                  <td className="border-b border-line py-1.5 pr-2 tabular-nums text-faint">{index + 1}</td>
                  <td className="border-b border-line py-1.5 pr-2 text-fog">{step.label}</td>
                  <td className="border-b border-line py-1.5">
                    <span className={STEP_STATUS_TEXT[step.status] || 'text-muted'}>
                      {STEP_STATUS_LABELS[step.status] || step.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </SheetFrame>
  );
}

/** One blast-radius table: direct or indirect dependents of the failed service. */
function AffectedTable({ heading, rows, note }) {
  return (
    <>
      <SheetSection>{heading}</SheetSection>
      {rows.length === 0 ? (
        <p className="text-xs text-muted">{note}</p>
      ) : (
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className="border-b border-line pb-1.5 text-left font-semibold text-muted">Service</th>
              <th className="border-b border-line pb-1.5 text-left font-semibold text-muted">Type</th>
              <th className="border-b border-line pb-1.5 text-right font-semibold text-muted">RTO</th>
              <th className="border-b border-line pb-1.5 text-right font-semibold text-muted">RPO</th>
              <th className="border-b border-line pb-1.5 text-left font-semibold text-muted">Reached by</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.serviceId}-${row.depth}`} className="align-top avoid-break">
                <td className="border-b border-line py-1.5 pr-2 font-medium text-fog">{row.name}</td>
                <td className="border-b border-line py-1.5 pr-2 text-muted">
                  {SERVICE_TYPE_LABELS[row.type] || row.type}
                </td>
                <td className="border-b border-line py-1.5 pr-2 text-right tabular-nums text-muted">
                  {formatMinutes(row.rto)}
                </td>
                <td className="border-b border-line py-1.5 pr-2 text-right tabular-nums text-muted">
                  {formatMinutes(row.rpo)}
                </td>
                <td className="border-b border-line py-1.5 text-muted">
                  {row.depth === 1 ? 'Direct dependency' : `${row.depth} hops (${row.path?.length || row.depth - 1} links)`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

/** GET /simulations/:id/impact, laid out for A4. */
function SimulationSheet({ api, sheet }) {
  if (!api.loading && !sheet) {
    return (
      <SheetFrame>
        <ErrorState
          message={oneLine(api.error) || 'Pick a simulation run above to build its detail report.'}
          onRetry={api.refresh}
        />
      </SheetFrame>
    );
  }

  if (!sheet) {
    return (
      <SheetFrame>
        <LoadingState label="Recomputing the blast radius…" />
      </SheetFrame>
    );
  }

  const summary = sheet.impact || {};
  const failed = sheet.failedService || null;
  const metrics = [
    { label: 'Services knocked out', value: String(summary.totalAffected ?? DASH) },
    { label: 'Direct dependents', value: String(summary.directCount ?? DASH) },
    { label: 'Indirect dependents', value: String(summary.indirectCount ?? DASH) },
    { label: 'Deepest chain', value: summary.maxDepth ? `${summary.maxDepth} hops` : DASH },
    { label: 'Worst-case RTO', value: summary.worstCaseRtoMinutes == null ? DASH : formatMinutes(summary.worstCaseRtoMinutes) },
    { label: 'Over 24 h RTO', value: String(summary.servicesOver24hRto ?? DASH) },
  ];

  return (
    <SheetFrame>
      <SheetHeader
        title={`Failure simulation report — ${sheet.scenarioName || 'Untitled scenario'}`}
        disclaimer={summary.note}
        meta={[
          { label: 'Simulation', value: `#${shortId(sheet.simulationId)}` },
          { label: 'Service failed', value: failed ? `${failed.name} (${SERVICE_TYPE_LABELS[failed.type] || failed.type})` : 'Service deleted' },
          { label: 'Failure type', value: summary.scenarioLabel || summary.failureType || 'Not recorded' },
          { label: 'Severity', value: SEVERITY_LABELS[summary.severity] || summary.severity || DASH },
          { label: 'Environment', value: 'Simulated exercise (no live infrastructure)' },
          { label: 'Generated', value: formatDateTime(new Date()) },
        ]}
      />

      <div className="avoid-break mt-[var(--s3)] flex flex-wrap items-center gap-2">
        <StatusBadge tone={SEVERITY_TONES[summary.severity] || 'info'} label={`Severity: ${SEVERITY_LABELS[summary.severity] || 'not recorded'}`} />
        {failed && (
          <StatusBadge
            size="sm"
            tone="info"
            label={`Service RTO ${formatMinutes(failed.rto)} · RPO ${formatMinutes(failed.rpo)}`}
          />
        )}
      </div>

      <SheetSection>Blast-radius summary</SheetSection>
      <dl className="avoid-break grid grid-cols-2 gap-[var(--s2)] sm:grid-cols-3">
        {metrics.map((m) => (
          <div key={m.label} className="rounded-lg border border-line px-3 py-2">
            <dt className="text-[0.65rem] uppercase tracking-wide text-faint">{m.label}</dt>
            <dd className="text-base font-semibold tabular-nums text-fog">{m.value}</dd>
          </div>
        ))}
      </dl>

      <AffectedTable
        heading={`Directly affected services (${summary.directCount ?? sheet.directlyAffected?.length ?? 0})`}
        rows={sheet.directlyAffected || []}
        note="Nothing depended on the failed service directly."
      />
      <AffectedTable
        heading={`Indirectly affected services (${summary.indirectCount ?? sheet.indirectlyAffected?.length ?? 0})`}
        rows={sheet.indirectlyAffected || []}
        note="No second-order dependencies were reached — the blast radius stopped at the first tier."
      />
    </SheetFrame>
  );
}

