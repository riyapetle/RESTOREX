/**
 * pages/Analytics.jsx — charts, computed by the API, drawn here.
 * Public: GET /analytics/overview and /analytics/readiness drive the
 * infrastructure and readiness charts, so a signed-out visitor sees real
 * aggregates. Drill-level charts (recovery performance, simulation history,
 * failed checklist steps) come from GET /drills and /simulations; /drills is
 * engineer/admin only, so those panels explain the gate instead of showing
 * invented numbers. Nothing here is a hard-coded demo value.
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3, ClipboardCheck, Gauge, ShieldCheck, Timer, TriangleAlert, Zap,
} from 'lucide-react';
import PageHeader from '../components/PageHeader.jsx';
import Panel from '../components/Panel.jsx';
import StatCard from '../components/StatCard.jsx';
import ScoreRing from '../components/ScoreRing.jsx';
import LoadingState from '../components/LoadingState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import EmptyState from '../components/EmptyState.jsx';
import SimulatedNotice from '../components/SimulatedNotice.jsx';
import {
  AXIS_PROPS, ChartArea, ChartKey, ChartTooltip, SCORE_COLORS, SERIES_COLORS, STATUS_COLORS,
} from '../components/ChartFrame.jsx';
import { Bar, BarChart, Cell, Line, LineChart, XAxis, YAxis } from 'recharts';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../hooks/useAuth.jsx';
import * as analyticsService from '../services/analytics.service.js';
import * as drillService from '../services/drill.service.js';
import * as simulationService from '../services/simulation.service.js';
import {
  DRILL_STATUS_LABELS, SCORE_RUBRIC, SERVICE_STATUS_TONES, SERVICE_TYPE_LABELS,
  SEVERITY_LABELS, scoreTone,
} from '../utils/constants.js';
import { formatDateTime, formatMinutes, formatScore, oneLine } from '../utils/format.js';

export default function Analytics() {
  const { canWrite } = useAuth();
  const overview = useApi(() => analyticsService.fetchOverview(), []);
  const readiness = useApi(() => analyticsService.fetchReadiness(), []);
  // /api/drills answers 403 for viewers, so the request is only made when allowed
  const drills = useApi(
    () => (canWrite ? drillService.listDrills() : Promise.resolve(null)),
    [canWrite],
  );
  const sims = useApi(() => simulationService.listSimulations(), []);
  const [drillFilter, setDrillFilter] = useState('');

  const services = overview.data?.services || null;
  const rows = readiness.data?.readiness || [];
  const drillsForCharts = useMemo(() => {
    const list = (drills.data?.drills || [])
      .filter((d) => d.readinessScore != null)
      .sort((a, b) => new Date(a.completedAt || a.startedAt) - new Date(b.completedAt || b.startedAt));
    return drillFilter ? list.filter((d) => d.status === drillFilter) : list;
  }, [drills.data, drillFilter]);

  /* ---- chart inputs, all derived from API rows ---- */
  const statusData = Object.entries(SERVICE_STATUS_TONES).map(([key]) => ({
    name: key[0].toUpperCase() + key.slice(1),
    key,
    count: services?.byStatus?.[key] ?? 0,
  }));
  const typeData = Object.entries(SERVICE_TYPE_LABELS).map(([key, label]) => ({
    name: label,
    count: services?.byType?.[key] ?? 0,
  })).filter((row) => row.count > 0);
  /* worst first, untested kept at the bottom with a visible zero-height bar */
  const readinessBars = rows.slice(0, 12).map((row) => ({
    name: row.name,
    score: row.avgReadinessScore ?? 0,
    untested: row.avgReadinessScore == null,
    drills: row.drillsScored,
  }));
  const perfSeries = drillsForCharts.map((drill, index) => ({
    name: `#${index + 1}`,
    label: `${drill.simulationId?.scenarioName || 'drill'} · ${formatDateTime(drill.completedAt || drill.startedAt)}`,
    score: drill.readinessScore,
    recovery: drill.actualRecoveryTime ?? drill.elapsedMinutes ?? null,
    rto: drill.rto,
  }));
  /* failed steps across every drill the API returned */
  const failedSteps = useMemo(() => {
    const tally = new Map();
    for (const drill of drills.data?.drills || []) {
      for (const step of drill.checklistSteps || []) {
        // older rows carry only the `completed` boolean; `pending` is not a failure
        const status = step.status || (step.completed ? 'completed' : 'pending');
        if (status !== 'failed') continue;
        const label = oneLine(step.label, 46) || 'Untitled step';
        tally.set(label, (tally.get(label) || 0) + 1);
      }
    }
    return [...tally.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [drills.data]);

  const avgScore = overview.data?.drills?.avgReadinessScore ?? null;

  return (
    <div className="flex flex-col gap-[var(--s3)]">
      <PageHeader
        title="Analytics"
        description="Recovery readiness, blast-radius history and checklist weak points, aggregated by the API from saved records."
        badge={{ tone: 'info', label: overview.data ? `aggregated ${formatDateTime(overview.data.generatedAt)}` : 'awaiting aggregates' }}
      />

      <SimulatedNotice />

      <div className="grid grid-cols-1 gap-[var(--s3)] sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Average readiness"
          value={formatScore(avgScore)}
          icon={Gauge}
          tone={scoreTone(avgScore)}
          hint={`${overview.data?.drills?.completedWithScore ?? '—'} completed drill${overview.data?.drills?.completedWithScore === 1 ? '' : 's'} scored`}
          loading={overview.loading}
        />
        <StatCard
          label="Services tracked"
          value={services?.total ?? '—'}
          icon={BarChart3}
          tone="info"
          hint={`${services?.isolatedCount ?? '—'} with no dependency edge`}
          loading={overview.loading}
        />
        <StatCard
          label="Average RTO target"
          value={services?.avgRtoMinutes == null ? '—' : formatMinutes(services.avgRtoMinutes)}
          icon={Timer}
          tone="info"
          hint={`RPO average ${services?.avgRpoMinutes == null ? '—' : formatMinutes(services.avgRpoMinutes)}`}
          loading={overview.loading}
        />
        <StatCard
          label="Simulations run"
          value={overview.data?.simulations?.total ?? '—'}
          icon={Zap}
          tone="info"
          hint={`${overview.data?.dependencies?.total ?? '—'} dependency edges traversed`}
          loading={overview.loading}
        />
      </div>

      <div className="grid grid-cols-1 gap-[var(--s3)] lg:grid-cols-12">
        <Panel
          className="lg:col-span-4"
          accent
          title="Readiness score"
          hint="Mean of every completed drill that the scorer was able to score."
        >
          {overview.loading ? <LoadingState rows={2} />
            : overview.error ? <ErrorState message={overview.error} onRetry={overview.refresh} />
            : (
              <div className="flex flex-col items-center gap-[var(--s2)]">
                <ScoreRing
                  score={avgScore}
                  label="Mean of scored drills"
                  sublabel={avgScore == null ? 'no completed drills yet' : `${overview.data.drills.completedWithScore} drills`}
                />
                <p className="text-center text-xs leading-relaxed text-muted">{SCORE_RUBRIC}</p>
              </div>
            )}
        </Panel>

        <Panel
          className="lg:col-span-4"
          title="Service status mix"
          hint="Count of registered services per health status."
        >
          {overview.loading ? <LoadingState rows={3} />
            : overview.error ? <ErrorState message={overview.error} onRetry={overview.refresh} />
            : services?.total === 0 ? (
              <EmptyState icon={BarChart3} title="No services registered" message="Add infrastructure on the Infrastructure page — the charts fill in as records exist." />
            ) : (
              <>
                <ChartArea height={220}>
                  <BarChart data={statusData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <XAxis dataKey="name" {...AXIS_PROPS} />
                    <YAxis allowDecimals={false} {...AXIS_PROPS} />
                    <ChartTooltip />
                    <Bar dataKey="count" name="Services" radius={[6, 6, 0, 0]} maxBarSize={64}>
                      {statusData.map((row) => (
                        <Cell key={row.key} fill={STATUS_COLORS[row.key]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ChartArea>
                <ChartKey
                  items={[
                    { label: `Healthy ${statusData[0].count}`, color: STATUS_COLORS.healthy },
                    { label: `Warning ${statusData[1].count}`, color: STATUS_COLORS.warning },
                    { label: `Failed ${statusData[2].count}`, color: STATUS_COLORS.failed },
                  ]}
                />
              </>
            )}
        </Panel>

        <Panel
          className="lg:col-span-4"
          title="Infrastructure by type"
          hint="Where the platform's dependencies actually sit."
          padded={false}
        >
          {overview.loading ? <div className="p-[var(--s3)]"><LoadingState rows={4} /></div>
            : overview.error ? <div className="p-[var(--s3)]"><ErrorState message={overview.error} onRetry={overview.refresh} /></div>
            : typeData.length === 0 ? (
              <EmptyState icon={BarChart3} title="Nothing to break down" message="Service types appear here once services are registered." />
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {typeData.map((row, index) => (
                  <li key={row.name} className="flex items-center gap-[var(--s2)] px-[var(--s3)] py-[var(--s2)]">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length] }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm text-fog">{row.name}</span>
                    <span className="w-24 shrink-0">
                      <span className="block h-1.5 rounded-full bg-white/10">
                        <span
                          className="block h-1.5 rounded-full"
                          style={{
                            width: `${Math.max(4, Math.round((row.count / (services?.total || 1)) * 100))}%`,
                            backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length],
                          }}
                        />
                      </span>
                    </span>
                    <span className="w-8 shrink-0 text-right text-sm tabular-nums text-muted">{row.count}</span>
                  </li>
                ))}
              </ul>
            )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-[var(--s3)] lg:grid-cols-12">
        <Panel
          className="lg:col-span-7"
          title="Readiness by service"
          hint="Worst first. A grey zero bar means untested — an untested service is not a safe service."
          footer={readiness.data ? `${readiness.data.count} service${readiness.data.count === 1 ? '' : 's'} returned · showing the ${readinessBars.length} weakest` : 'Loading readiness…'}
        >
          {readiness.loading ? <LoadingState rows={5} />
            : readiness.error ? <ErrorState message={readiness.error} onRetry={readiness.refresh} />
            : readinessBars.length === 0 ? (
              <EmptyState icon={Gauge} title="No services to rank" message="Register services to see how each one scores against its drills." />
            ) : (
              <ChartArea height={Math.max(220, readinessBars.length * 30)}>
                <BarChart data={readinessBars} layout="vertical" margin={{ top: 4, right: 16, left: 6, bottom: 4 }}>
                  <XAxis type="number" domain={[0, 100]} {...AXIS_PROPS} />
                  <YAxis type="category" dataKey="name" width={130} {...AXIS_PROPS} />
                  <ChartTooltip />
                  <Bar dataKey="score" name="Average readiness" radius={[0, 6, 6, 0]} maxBarSize={18}>
                    {readinessBars.map((row) => (
                      <Cell key={row.name} fill={row.untested ? SCORE_COLORS.info : SCORE_COLORS[scoreTone(row.score)]} />
                    ))}
                  </Bar>
                </BarChart>
              </ChartArea>
            )}
        </Panel>

        <Panel
          className="lg:col-span-5"
          title="Recovery performance"
          hint="Readiness score of each scored drill, oldest on the left."
          actions={(
            <select
              className="input w-auto py-1.5 text-xs"
              aria-label="Filter scored drills by status"
              value={drillFilter}
              onChange={(event) => setDrillFilter(event.target.value)}
            >
              <option value="">All scored drills</option>
              {Object.entries(DRILL_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          )}
          footer={canWrite ? SCORE_RUBRIC : undefined}
        >
          {!canWrite ? (
            <EmptyState
              icon={ShieldCheck}
              title="Drill history needs an engineer sign-in"
              message="The RESTOREX API returns drill records to engineer and admin accounts only, so this chart is empty for viewers rather than filled with stand-in values."
              action={<Link to="/login" className="btn btn-primary btn-sm">Sign in</Link>}
            />
          ) : drills.loading ? <LoadingState rows={4} />
            : drills.error ? <ErrorState message={drills.error} onRetry={drills.refresh} />
            : perfSeries.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="No scored drills yet"
                message="A drill is scored when it is closed out. Complete one on the Recovery Drills page to start the trend line."
                action={<Link to="/drills" className="btn btn-primary btn-sm">Open drills</Link>}
              />
            ) : (
              <>
                <ChartArea height={220}>
                  <LineChart data={perfSeries} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                    <XAxis dataKey="name" {...AXIS_PROPS} />
                    <YAxis domain={[0, 100]} {...AXIS_PROPS} />
                    <ChartTooltip labelForm={(label) => perfSeries.find((p) => p.name === label)?.label || label} />
                    <Line
                      type="monotone"
                      dataKey="score"
                      name="Readiness score"
                      stroke={SERIES_COLORS[0]}
                      strokeWidth={2}
                      dot={{ r: 3, fill: SERIES_COLORS[0], strokeWidth: 0 }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ChartArea>
                <ul className="mt-[var(--s2)] flex flex-col gap-1.5">
                  {perfSeries.slice(-4).reverse().map((point) => (
                    <li key={point.name} className="flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0 flex-1 truncate text-muted">{oneLine(point.label, 52)}</span>
                      <span className="shrink-0 tabular-nums text-fog">
                        {point.recovery == null ? 'time not recorded' : `${formatMinutes(point.recovery)} vs RTO ${formatMinutes(point.rto)}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-[var(--s3)] lg:grid-cols-12">
        <Panel
          className="lg:col-span-7"
          title="Simulation history"
          hint="Every blast-radius run on record, newest first."
          padded={false}
          actions={<Link to="/simulations" className="btn btn-ghost btn-sm">Run a simulation</Link>}
          footer={sims.data ? `${sims.data.count} run${sims.data.count === 1 ? '' : 's'} returned by the API` : 'Loading runs…'}
        >
          {sims.loading ? <div className="p-[var(--s3)]"><LoadingState rows={5} /></div>
            : sims.error ? <div className="p-[var(--s3)]"><ErrorState message={sims.error} onRetry={sims.refresh} /></div>
            : (sims.data?.simulations || []).length === 0 ? (
              <EmptyState icon={Zap} title="No simulations yet" message="Failure runs appear here with their severity, so the trend of what breaks becomes visible." />
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {sims.data.simulations.slice(0, 8).map((sim) => (
                  <li key={sim._id} className="flex flex-wrap items-center gap-x-[var(--s2)] gap-y-1 px-[var(--s3)] py-[var(--s2)]">
                    <span className="min-w-0 flex-1 truncate text-sm text-fog">{oneLine(sim.scenarioName, 60)}</span>
                    <span className="shrink-0 text-xs text-muted">{sim.failedServiceId?.name || 'service deleted'}</span>
                    <span className="shrink-0 text-xs text-faint">{sim.summary?.totalAffected ?? '—'} affected</span>
                    <span className="shrink-0 text-xs text-muted">
                      {SEVERITY_LABELS[sim.summary?.severity] || '—'}
                    </span>
                    <span className="w-full shrink-0 text-[0.7rem] text-faint sm:w-auto">{formatDateTime(sim.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
        </Panel>

        <Panel
          className="lg:col-span-5"
          title="Failed recovery steps"
          hint="Checklist steps marked failed across drills — the repeated ones are the real gaps."
        >
          {!canWrite ? (
            <EmptyState
              icon={TriangleAlert}
              title="Step outcomes need an engineer sign-in"
              message="Checklist results live with the drill records, which the API keeps behind engineer access."
            />
          ) : drills.loading ? <LoadingState rows={4} />
            : drills.error ? <ErrorState message={drills.error} onRetry={drills.refresh} />
            : failedSteps.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="No failed steps recorded"
                message="Either every step has passed so far, or no drill has been closed out yet."
              />
            ) : (
              <>
                <ChartArea height={Math.max(180, failedSteps.length * 34)}>
                  <BarChart data={failedSteps} layout="vertical" margin={{ top: 4, right: 12, left: 6, bottom: 4 }}>
                    <XAxis type="number" allowDecimals={false} {...AXIS_PROPS} />
                    <YAxis type="category" dataKey="name" width={150} {...AXIS_PROPS} />
                    <ChartTooltip />
                    <Bar dataKey="count" name="Times failed" fill={STATUS_COLORS.failed} radius={[0, 6, 6, 0]} maxBarSize={18} />
                  </BarChart>
                </ChartArea>
                <p className="mt-[var(--s2)] text-xs leading-relaxed text-muted">
                  Counts come from the saved checklist on each drill. Fixing a recurring step usually
                  means editing the scenario template, not the score.
                </p>
              </>
            )}
        </Panel>
      </div>
    </div>
  );
}
