/**
 * pages/Dashboard.jsx — command overview.
 * Every figure is read live: GET /analytics/overview for the counts,
 * GET /analytics/readiness for the per-service scores, GET /simulations for the
 * recent runs, and GET /drills (signed-in only) for the RTO/RPO verdicts. There
 * is no placeholder dataset in this file — an empty platform shows empty states,
 * and backend/scripts/seed-demo.mjs is what puts labelled demo data in.
 */
import { Link } from 'react-router-dom';
import {
  Activity, ArrowRight, ClipboardCheck, Database, HeartPulse, Network,
  Server, TriangleAlert, Zap,
} from 'lucide-react';
import PageHeader from '../components/PageHeader.jsx';
import Panel from '../components/Panel.jsx';
import StatCard from '../components/StatCard.jsx';
import ScoreRing from '../components/ScoreRing.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import LoadingState from '../components/LoadingState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import EmptyState from '../components/EmptyState.jsx';
import SimulatedNotice from '../components/SimulatedNotice.jsx';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../hooks/useAuth.jsx';
import * as analyticsService from '../services/analytics.service.js';
import * as simulationService from '../services/simulation.service.js';
import * as drillService from '../services/drill.service.js';
import { scoreTone, SEVERITY_LABELS, SEVERITY_TONES, DRILL_STATUS_LABELS, DRILL_STATUS_TONES } from '../utils/constants.js';
import { formatMinutes, formatRelative, formatScore, oneLine } from '../utils/format.js';

const byStatus = (map, key) => map?.[key] ?? 0;

const SCORE_TEXT = { ok: 'text-ok', warn: 'text-warn', fail: 'text-fail', info: 'text-faint' };

export default function Dashboard() {
  const { isAuthenticated } = useAuth();
  const overview = useApi(() => analyticsService.fetchOverview(), []);
  const readiness = useApi(() => analyticsService.fetchReadiness(), []);
  const sims = useApi(() => simulationService.listSimulations(), []);
  const drills = useApi(
    () => (isAuthenticated ? drillService.listDrills() : Promise.resolve(null)),
    [isAuthenticated],
  );

  const data = overview.data;
  const services = data?.services || {};
  const healthy = byStatus(services.byStatus, 'healthy');
  const degraded = byStatus(services.byStatus, 'warning');
  const failed = byStatus(services.byStatus, 'failed');
  const rows = readiness.data?.readiness || [];
  const simList = (sims.data?.simulations || []).slice(0, 5);
  const drillList = drills.data?.drills || [];

  const verdicts = drillList.reduce(
    (acc, d) => {
      const b = d.scoreBreakdown;
      if (!b) return acc;
      if (b.rto?.result === 'Passed') acc.rtoPassed += 1;
      if (b.rto?.result === 'Failed') acc.rtoFailed += 1;
      if (b.rpo?.result === 'Passed') acc.rpoPassed += 1;
      if (b.rpo?.result === 'Failed') acc.rpoFailed += 1;
      return acc;
    },
    { rtoPassed: 0, rtoFailed: 0, rpoPassed: 0, rpoFailed: 0 },
  );

  const activity = [
    ...simList.map((s) => ({
      key: `s-${s._id}`,
      to: '/simulations',
      icon: Zap,
      title: s.failedServiceId?.name || 'Deleted service',
      meta: `${oneLine(s.scenarioName, 42)} · ${SEVERITY_LABELS[s.summary?.severity] || 'no'} impact`,
      at: s.createdAt,
      badge: { tone: SEVERITY_TONES[s.summary?.severity] || 'info', label: SEVERITY_LABELS[s.summary?.severity] || '—' },
    })),
    ...drillList.slice(0, 5).map((d) => ({
      key: `d-${d._id}`,
      to: '/drills',
      icon: ClipboardCheck,
      title: d.simulationId?.failedServiceId?.name || 'Drill',
      meta: `${DRILL_STATUS_LABELS[d.status] || d.status}${d.readinessScore != null ? ` · score ${formatScore(d.readinessScore)}` : ' · not scored yet'}`,
      at: d.startedAt,
      badge: { tone: DRILL_STATUS_TONES[d.status] || 'info', label: DRILL_STATUS_LABELS[d.status] || d.status },
    })),
  ]
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, 7);

  return (
    <div className="flex flex-col gap-[var(--s3)]">
      <PageHeader
        title="Command overview"
        description="Service health, blast-radius history and recovery readiness across the simulated estate."
        badge={{ tone: 'info', label: `${services.total ?? '—'} services tracked` }}
        actions={
          <>
            <Link to="/simulations" className="btn btn-ghost btn-sm">
              <Zap aria-hidden="true" size={15} /> Run simulation
            </Link>
            <Link to="/drills" className="btn btn-primary btn-sm">
              <ClipboardCheck aria-hidden="true" size={15} /> Start drill
            </Link>
          </>
        }
      />

      <SimulatedNotice />

      {overview.error && (
        <ErrorState message={overview.error} onRetry={overview.refresh} />
      )}

      <section className="grid grid-cols-1 gap-[var(--s2)] sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Infrastructure services"
          value={services.total}
          icon={Server}
          tone="brand"
          loading={overview.loading}
          hint={`${services.isolatedCount ?? 0} not in any dependency`}
        />
        <StatCard
          label="Healthy services"
          value={overview.loading ? null : healthy}
          unit={`of ${services.total ?? '—'}`}
          icon={HeartPulse}
          tone="ok"
          loading={overview.loading}
          badge={degraded ? { tone: 'warn', label: `${degraded} degraded` } : undefined}
        />
        <StatCard
          label="Failed services"
          value={overview.loading ? null : failed}
          icon={TriangleAlert}
          tone={failed > 0 ? 'fail' : 'ok'}
          loading={overview.loading}
          hint={failed > 0 ? 'Run a simulation to size the blast radius' : 'No service currently marked failed'}
        />
        <StatCard
          label="Simulations run"
          value={data?.simulations?.total}
          icon={Activity}
          tone="info"
          loading={overview.loading}
          hint={`${data?.dependencies?.total ?? '—'} dependency edges`}
        />
      </section>

      <section className="grid grid-cols-1 gap-[var(--s3)] lg:grid-cols-12">
        <Panel
          className="lg:col-span-4"
          title="Recovery readiness score"
          hint="Average of completed drills"
          accent
        >
          {overview.loading ? (
            <LoadingState rows={2} label="Loading readiness score…" />
          ) : overview.error ? (
            <p className="text-sm text-muted">Score unavailable — {overview.error}</p>
          ) : (
            <div className="flex flex-col items-center gap-[var(--s2)]">
              <ScoreRing
                score={data?.drills?.avgReadinessScore ?? null}
                sublabel={
                  data?.drills?.completedWithScore
                    ? `Across ${data.drills.completedWithScore} scored drill${data.drills.completedWithScore === 1 ? '' : 's'}`
                    : 'No completed drill yet — run one to get a real score'
                }
              />
              <div className="grid w-full grid-cols-2 gap-2">
                {[
                  { label: 'Avg RTO target', value: formatMinutes(services.avgRtoMinutes) },
                  { label: 'Avg RPO target', value: formatMinutes(services.avgRpoMinutes) },
                ].map((item) => (
                  <div key={item.label} className="rounded-lg border border-line/70 bg-ink/40 px-3 py-2">
                    <p className="text-[0.65rem] uppercase tracking-wider text-faint">{item.label}</p>
                    <p className="text-sm font-bold text-fog">{item.value}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Panel>

        <Panel
          className="lg:col-span-8"
          title="Readiness by service"
          hint="Worst first · untested services are listed, never scored zero"
          actions={<Link to="/analytics" className="btn btn-ghost btn-sm">Analytics <ArrowRight aria-hidden="true" size={14} /></Link>}
        >
          {readiness.loading ? (
            <LoadingState rows={5} />
          ) : readiness.error ? (
            <ErrorState message={readiness.error} onRetry={readiness.refresh} compact />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Database}
              title="No services yet"
              message="Add services on the Infrastructure page to start scoring readiness."
              action={<Link to="/infrastructure" className="btn btn-primary btn-sm">Add a service</Link>}
            />
          ) : (
            <ul className="flex flex-col gap-1.5">
              {rows.slice(0, 6).map((row) => (
                <li key={row.serviceId} className="flex items-center gap-3 rounded-lg border border-line/70 bg-ink/40 px-3 py-2">
                  <span
                    className={`w-12 shrink-0 text-sm font-extrabold tabular-nums ${
                      row.avgReadinessScore == null ? 'text-faint' : SCORE_TEXT[scoreTone(row.avgReadinessScore)]
                    }`}
                  >
                    {formatScore(row.avgReadinessScore)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-fog">{row.name}</p>
                    <p className="truncate text-[0.7rem] text-faint">
                      {row.type} · RTO {formatMinutes(row.rto)} · RPO {formatMinutes(row.rpo)}
                    </p>
                  </div>
                  <StatusBadge
                    size="sm"
                    tone={row.drillsScored ? scoreTone(row.avgReadinessScore) : 'info'}
                    label={
                      row.drillsScored
                        ? `${row.drillsScored} drill${row.drillsScored === 1 ? '' : 's'} · last ${formatRelative(row.lastDrillAt)}`
                        : 'Not tested'
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel className="lg:col-span-5" title="RTO / RPO status" hint="Verdicts recorded by drills">
          {!isAuthenticated ? (
            <EmptyState
              compact
              icon={ClipboardCheck}
              title="Sign in to see drill verdicts"
              message="Recovery drills need an account — the read-only pages stay open."
              action={<Link to="/login" className="btn btn-primary btn-sm">Sign in</Link>}
            />
          ) : drills.loading ? (
            <LoadingState rows={3} />
          ) : drills.error ? (
            <ErrorState message={drills.error} onRetry={drills.refresh} compact />
          ) : drillList.length === 0 ? (
            <EmptyState
              compact
              icon={ClipboardCheck}
              title="No drills recorded"
              message="Start a drill from a completed simulation to test recovery against RTO and RPO."
              action={<Link to="/simulations" className="btn btn-primary btn-sm">Open simulations</Link>}
            />
          ) : (
            <div className="flex flex-col gap-2">
              {[
                { label: 'RTO achieved', passed: verdicts.rtoPassed, failed: verdicts.rtoFailed },
                { label: 'RPO achieved', passed: verdicts.rpoPassed, failed: verdicts.rpoFailed },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3 rounded-lg border border-line/70 bg-ink/40 px-3 py-2.5">
                  <p className="text-xs font-semibold text-fog">{row.label}</p>
                  <div className="flex items-center gap-2">
                    <StatusBadge size="sm" tone="ok" label={`${row.passed} passed`} />
                    <StatusBadge size="sm" tone={row.failed ? 'fail' : 'info'} label={`${row.failed} failed`} />
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap gap-2 pt-1">
                {Object.entries(data?.drills?.byStatus || {}).map(([status, count]) => (
                  <StatusBadge key={status} size="sm" tone={DRILL_STATUS_TONES[status] || 'info'} label={`${DRILL_STATUS_LABELS[status] || status}: ${count}`} />
                ))}
              </div>
            </div>
          )}
        </Panel>

        <Panel
          className="lg:col-span-7"
          title="Recent activity"
          hint="Latest simulations and drills"
          actions={<Network aria-hidden="true" size={16} className="text-faint" />}
        >
          {activity.length === 0 ? (
            <EmptyState
              compact
              icon={Activity}
              title="Nothing has run yet"
              message="Run a failure simulation to populate the activity feed."
              action={<Link to="/simulations" className="btn btn-primary btn-sm">New simulation</Link>}
            />
          ) : (
            <ul className="flex flex-col gap-1">
              {activity.map((item) => (
                <li key={item.key}>
                  <Link
                    to={item.to}
                    className="flex items-center gap-3 rounded-lg px-2.5 py-2 transition-colors hover:bg-elevated"
                  >
                    <item.icon aria-hidden="true" size={15} className="shrink-0 text-brand" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-fog">{item.title}</p>
                      <p className="truncate text-[0.7rem] text-muted">{item.meta}</p>
                    </div>
                    <StatusBadge size="sm" {...item.badge} />
                    <span className="hidden w-24 shrink-0 text-right text-[0.7rem] text-faint sm:block">
                      {formatRelative(item.at)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </section>
    </div>
  );
}
