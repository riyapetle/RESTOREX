/**
 * pages/Infrastructure.jsx — the service register.
 * Reads GET /services (with the filters sent to the API, not sliced in the
 * browser), GET /dependencies for the edge list and GET /dependencies/graph
 * for the map. Picking a row fetches GET /services/:id, which is the only
 * place the API hands back that service's dependsOn / dependents lists.
 * Writes follow the backend's guards: engineer/admin may create and edit,
 * only admin may delete a service (an edge can be removed by an engineer).
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Database, GitMerge, Pencil, Plus, Search, Server, Trash2, Unlink,
} from 'lucide-react';
import PageHeader from '../components/PageHeader.jsx';
import Panel from '../components/Panel.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import LoadingState from '../components/LoadingState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import EmptyState from '../components/EmptyState.jsx';
import SimulatedNotice from '../components/SimulatedNotice.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ServiceFormModal from '../components/ServiceFormModal.jsx';
import DependencyFormModal from '../components/DependencyFormModal.jsx';
import DependencyGraph from '../components/DependencyGraph.jsx';
import { useApi, useAction } from '../hooks/useApi.js';
import { useAuth } from '../hooks/useAuth.jsx';
import * as serviceService from '../services/service.service.js';
import * as dependencyService from '../services/dependency.service.js';
import {
  SERVICE_TYPES, SERVICE_STATUSES, SERVICE_TYPE_LABELS, SERVICE_STATUS_TONES,
} from '../utils/constants.js';
import { formatMinutes, oneLine } from '../utils/format.js';

const idOf = (v) => (v && typeof v === 'object' ? String(v._id ?? v.id) : String(v));

const selectClass = 'input';

export default function Infrastructure() {
  const { canWrite, canDelete } = useAuth();

  /* ---- filters (applied server-side) ---- */
  const [draft, setDraft] = useState({ search: '', status: '', type: '' });
  const [query, setQuery] = useState({ search: '', status: '', type: '' });
  const filtersOn = Boolean(query.search || query.status || query.type);

  /* ---- selection + dialogs ---- */
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState({ open: false, service: null });
  const [depFormOpen, setDepFormOpen] = useState(false);
  const [confirm, setConfirm] = useState(null); // { kind: 'service' | 'edge', item }

  /* ---- fetches ---- */
  const params = useMemo(() => ({
    ...(query.search ? { search: query.search } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.type ? { type: query.type } : {}),
  }), [query]);

  const services = useApi(() => serviceService.listServices(params), [params]);
  const edges = useApi(() => dependencyService.listDependencies(), []);
  const graph = useApi(() => dependencyService.fetchGraph(), []);
  const detail = useApi(
    () => (selectedId ? serviceService.getService(selectedId) : Promise.resolve(null)),
    [selectedId],
  );

  const save = useAction();
  const remove = useAction();
  const edgeAction = useAction();
  const [fieldErrors, setFieldErrors] = useState({});

  const serviceList = services.data?.services || [];
  const edgeList = edges.data?.dependencies || [];

  const refreshAll = () => {
    services.refresh();
    edges.refresh();
    graph.refresh();
    detail.refresh();
  };

  /** How many recorded edges touch a service in either direction. */
  const edgeCountFor = (id) => edgeList.filter(
    (e) => idOf(e.sourceServiceId) === id || idOf(e.dependsOnServiceId) === id,
  ).length;

  const nameOf = (ref) => (ref && typeof ref === 'object' ? ref.name : null)
    || serviceList.find((s) => s._id === idOf(ref))?.name
    || 'Unknown service';

  /* ---- actions ---- */
  const applyFilters = (event) => {
    event.preventDefault();
    setQuery({
      search: draft.search.trim(),
      status: draft.status,
      type: draft.type,
    });
  };

  const clearFilters = () => {
    setDraft({ search: '', status: '', type: '' });
    setQuery({ search: '', status: '', type: '' });
  };

  const closeForm = () => {
    setForm({ open: false, service: null });
    setFieldErrors({});
    save.clearError();
  };

  const submitService = async (payload) => {
    const editing = form.service;
    const res = await save.run(
      () => (editing
        ? serviceService.updateService(editing._id, payload)
        : serviceService.createService(payload)),
      {
        onDone: ({ service }) => {
          closeForm();
          refreshAll();
          if (!editing) setSelectedId(service._id);
        },
      },
    );
    if (!res.ok) setFieldErrors(res.fieldErrors || {});
  };

  const submitDependency = async (payload) => {
    const res = await edgeAction.run(() => dependencyService.createDependency(payload), {
      onDone: () => {
        setDepFormOpen(false);
        refreshAll();
      },
    });
    if (!res.ok) setFieldErrors(res.fieldErrors || {});
  };

  const runConfirm = async () => {
    if (!confirm) return;
    const res = await remove.run(
      () => (confirm.kind === 'service'
        ? serviceService.deleteService(confirm.item._id)
        : dependencyService.deleteDependency(confirm.item._id)),
      {
        onDone: () => {
          if (confirm.kind === 'service' && selectedId === confirm.item._id) setSelectedId(null);
          setConfirm(null);
          remove.clearError();
          refreshAll();
        },
      },
    );
    if (!res.ok) return; // the dialog shows the API message (e.g. the 409)
  };

  return (
    <div className="flex flex-col gap-[var(--s3)]">
      <PageHeader
        title="Infrastructure"
        description="Every service in the simulated estate, its recovery targets and what it depends on."
        badge={{
          tone: filtersOn ? 'info' : 'ok',
          label: `${services.data?.count ?? '—'} of ${serviceList.length || services.data?.count || 0} shown`,
        }}
        actions={
          canWrite ? (
            <>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => { setFieldErrors({}); edgeAction.clearError(); setDepFormOpen(true); }}
                disabled={serviceList.length < 2}
              >
                <GitMerge aria-hidden="true" size={15} /> Add dependency
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => { setFieldErrors({}); save.clearError(); setForm({ open: true, service: null }); }}
              >
                <Plus aria-hidden="true" size={15} /> Add service
              </button>
            </>
          ) : (
            <span className="text-[0.7rem] text-faint">Viewer access — read only</span>
          )
        }
      />

      <SimulatedNotice text="This register describes a practice environment. Nothing here is connected to real AWS or production resources." />

      <Panel
        title="Find a service"
        hint="Filters run on the API, so the counts below match what is stored."
        padded
      >
        <form className="flex flex-col gap-2 lg:flex-row lg:items-end" onSubmit={applyFilters}>
          <div className="relative flex-1">
            <label htmlFor="svc-search" className="sr-only">Search services</label>
            <Search
              aria-hidden="true"
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
            />
            <input
              id="svc-search"
              className={`${selectClass} pl-9`}
              placeholder="Search by name or description"
              value={draft.search}
              onChange={(e) => setDraft((d) => ({ ...d, search: e.target.value }))}
            />
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="flt-status" className="text-[0.65rem] font-bold uppercase tracking-wider text-faint">Status</label>
              <select
                id="flt-status"
                className={`${selectClass} w-[10rem]`}
                value={draft.status}
                onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value }))}
              >
                <option value="">All statuses</option>
                {SERVICE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="flt-type" className="text-[0.65rem] font-bold uppercase tracking-wider text-faint">Type</label>
              <select
                id="flt-type"
                className={`${selectClass} w-[11rem]`}
                value={draft.type}
                onChange={(e) => setDraft((d) => ({ ...d, type: e.target.value }))}
              >
                <option value="">All types</option>
                {SERVICE_TYPES.map((t) => <option key={t} value={t}>{SERVICE_TYPE_LABELS[t] || t}</option>)}
              </select>
            </div>

            <button type="submit" className="btn btn-primary btn-sm">
              <Search aria-hidden="true" size={14} /> Apply
            </button>
            {filtersOn && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>Clear</button>
            )}
          </div>
        </form>
      </Panel>

      <div className="grid grid-cols-1 gap-[var(--s3)] lg:grid-cols-12">
        <Panel
          className="lg:col-span-7"
          title="Services"
          hint="Select a row to see what it depends on"
          padded={false}
          footer={
            services.data
              ? `${services.data.count} service${services.data.count === 1 ? '' : 's'} returned by the API`
              : null
          }
        >
          {services.loading ? (
            <LoadingState rows={6} label="Loading services…" />
          ) : services.error ? (
            <div className="p-[var(--s3)]">
              <ErrorState message={services.error} onRetry={services.refresh} />
            </div>
          ) : serviceList.length === 0 ? (
            <div className="p-[var(--s3)]">
              <EmptyState
                icon={Server}
                title={filtersOn ? 'No service matches those filters' : 'No services registered yet'}
                message={filtersOn
                  ? 'Widen the search or clear the filters to see the rest of the estate.'
                  : 'Add the services you want to practise recovering — name, type, RTO and RPO.'}
                action={filtersOn
                  ? <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>Clear filters</button>
                  : (canWrite
                    ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm({ open: true, service: null })}>Add service</button>
                    : <Link to="/login" className="btn btn-primary btn-sm">Sign in to add services</Link>)}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-[0.65rem] uppercase tracking-wider text-faint">
                    <th scope="col" className="px-[var(--s3)] py-2.5 font-bold">Service</th>
                    <th scope="col" className="px-3 py-2.5 font-bold">Status</th>
                    <th scope="col" className="px-3 py-2.5 font-bold">RTO</th>
                    <th scope="col" className="px-3 py-2.5 font-bold">RPO</th>
                    <th scope="col" className="px-3 py-2.5 font-bold">Links</th>
                    {(canWrite || canDelete) && (
                      <th scope="col" className="px-[var(--s3)] py-2.5 text-right font-bold">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {serviceList.map((svc) => {
                    const active = svc._id === selectedId;
                    const links = edgeCountFor(svc._id);
                    return (
                      <tr
                        key={svc._id}
                        onClick={() => setSelectedId(active ? null : svc._id)}
                        aria-selected={active}
                        tabIndex={0}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setSelectedId(active ? null : svc._id);
                          }
                        }}
                        className={`cursor-pointer border-b border-line/60 transition-colors last:border-0 ${
                          active ? 'bg-brand/12' : 'hover:bg-elevated'
                        }`}
                      >
                        <td className="px-[var(--s3)] py-2.5">
                          <p className="font-semibold text-fog">{svc.name}</p>
                          <p className="text-[0.7rem] text-faint">
                            {SERVICE_TYPE_LABELS[svc.type] || svc.type}
                            {svc.description ? ` · ${oneLine(svc.description, 52)}` : ''}
                          </p>
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge size="sm" tone={SERVICE_STATUS_TONES[svc.status] || 'info'} label={svc.status} />
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-fog">{formatMinutes(svc.rto)}</td>
                        <td className="px-3 py-2.5 tabular-nums text-fog">{formatMinutes(svc.rpo)}</td>
                        <td className="px-3 py-2.5">
                          <span className={links ? 'text-fog' : 'text-faint'}>
                            {links || <StatusBadge size="sm" tone="info" label="Isolated" dot={false} />}
                          </span>
                        </td>
                        {(canWrite || canDelete) && (
                          <td className="px-[var(--s3)] py-2.5">
                            <div className="flex items-center justify-end gap-1">
                              {canWrite && (
                                <button
                                  type="button"
                                  className="icon-btn"
                                  aria-label={`Edit ${svc.name}`}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setFieldErrors({});
                                    save.clearError();
                                    setForm({ open: true, service: svc });
                                  }}
                                >
                                  <Pencil aria-hidden="true" size={15} />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  className="icon-btn icon-btn-danger"
                                  aria-label={`Delete ${svc.name}`}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    remove.clearError();
                                    setConfirm({ kind: 'service', item: svc });
                                  }}
                                >
                                  <Trash2 aria-hidden="true" size={15} />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel
          className="lg:col-span-5"
          title="Dependency links"
          hint="“A depends on B” — if B fails, A is affected"
          padded={false}
          actions={canWrite && serviceList.length >= 2 ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => { setFieldErrors({}); edgeAction.clearError(); setDepFormOpen(true); }}
            >
              <Plus aria-hidden="true" size={14} /> Link
            </button>
          ) : null}
        >
          {edges.loading ? (
            <div className="p-[var(--s3)]"><LoadingState rows={5} label="Loading dependencies…" /></div>
          ) : edges.error ? (
            <div className="p-[var(--s3)]"><ErrorState message={edges.error} onRetry={edges.refresh} compact /></div>
          ) : edgeList.length === 0 ? (
            <div className="p-[var(--s3)]">
              <EmptyState
                compact
                icon={GitMerge}
                title="No dependencies recorded"
                message="Without links, a failure has no blast radius. Link each service to what it cannot run without."
                action={canWrite && serviceList.length >= 2
                  ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setDepFormOpen(true)}>Add dependency</button>
                  : undefined}
              />
            </div>
          ) : (
            <ul className="max-h-[34rem] divide-y divide-line/60 overflow-y-auto">
              {edgeList.map((edge) => {
                const source = nameOf(edge.sourceServiceId);
                const target = nameOf(edge.dependsOnServiceId);
                const touches = selectedId
                  && (idOf(edge.sourceServiceId) === selectedId || idOf(edge.dependsOnServiceId) === selectedId);
                return (
                  <li
                    key={edge._id}
                    className={`flex items-center gap-2 px-[var(--s3)] py-2.5 transition-colors ${
                      touches ? 'bg-brand/10' : 'hover:bg-elevated'
                    }`}
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => setSelectedId(idOf(edge.sourceServiceId))}
                    >
                      <p className="truncate text-sm text-fog">
                        <span className="font-semibold">{source}</span>
                        <span className="mx-1.5 text-brand" aria-hidden="true">→</span>
                        <span className="font-semibold">{target}</span>
                      </p>
                      <p className="truncate text-[0.68rem] text-faint">
                        fails {target}, affects {source}
                      </p>
                    </button>
                    {canWrite && (
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger shrink-0"
                        aria-label={`Remove dependency: ${source} depends on ${target}`}
                        onClick={() => {
                          remove.clearError();
                          setConfirm({ kind: 'edge', item: edge });
                        }}
                      >
                        <Unlink aria-hidden="true" size={15} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          className="lg:col-span-12"
          title={detail.data?.service ? detail.data.service.name : 'Service detail'}
          hint="Direct dependencies and the services that would feel its failure"
          accent
          actions={detail.data?.service && canWrite ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setFieldErrors({});
                save.clearError();
                setForm({ open: true, service: detail.data.service });
              }}
            >
              <Pencil aria-hidden="true" size={14} /> Edit
            </button>
          ) : null}
        >
          {!selectedId ? (
            <EmptyState
              compact
              icon={Database}
              title="No service selected"
              message="Pick a row above to see its recovery targets and the links around it."
            />
          ) : detail.loading ? (
            <LoadingState rows={3} label="Loading service detail…" />
          ) : detail.error ? (
            <ErrorState message={detail.error} onRetry={detail.refresh} compact />
          ) : !detail.data?.service ? (
            // a row can be selected a frame before its fetch starts (right after
            // a save re-selects the service it created), so data may still be null
            <EmptyState
              compact
              icon={Database}
              title="No service selected"
              message="Pick a row above to see its recovery targets and the links around it."
            />
          ) : (
            <div className="flex flex-col gap-[var(--s3)]">
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: 'Status', value: detail.data.service.status },
                  { label: 'Type', value: SERVICE_TYPE_LABELS[detail.data.service.type] || detail.data.service.type },
                  { label: 'RTO target', value: formatMinutes(detail.data.service.rto) },
                  { label: 'RPO target', value: formatMinutes(detail.data.service.rpo) },
                ].map((item) => (
                  <div key={item.label} className="rounded-lg border border-line/70 bg-ink/40 px-3 py-2">
                    <dt className="text-[0.65rem] uppercase tracking-wider text-faint">{item.label}</dt>
                    <dd className="mt-0.5 text-sm font-bold text-fog">{item.value}</dd>
                  </div>
                ))}
              </dl>

              {detail.data.service.description && (
                <p className="max-w-3xl text-sm leading-relaxed text-muted">{detail.data.service.description}</p>
              )}

              <div className="grid grid-cols-1 gap-[var(--s2)] md:grid-cols-2">
                <RefList title="Depends on" items={detail.data.dependsOn} empty="Nothing — this service runs alone." onSelect={setSelectedId} />
                <RefList title="Depended on by" items={detail.data.dependents} empty="No service depends on it." onSelect={setSelectedId} />
              </div>
            </div>
          )}
        </Panel>

        <Panel
          className="lg:col-span-12"
          title="Dependency graph"
          hint="Layered by depth · hover to trace a path, click to select"
          padded={false}
        >
          {graph.loading ? (
            <div className="p-[var(--s3)]"><LoadingState rows={4} label="Building the graph…" /></div>
          ) : graph.error ? (
            <div className="p-[var(--s3)]"><ErrorState message={graph.error} onRetry={graph.refresh} compact /></div>
          ) : (graph.data?.nodes?.length || 0) === 0 ? (
            <div className="p-[var(--s3)]">
              <EmptyState compact icon={Server} title="Nothing to draw yet" message="The map appears once services exist." />
            </div>
          ) : (
            <DependencyGraph
              nodes={graph.data.nodes}
              edges={graph.data.edges}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          )}
        </Panel>
      </div>

      <ServiceFormModal
        open={form.open}
        initial={form.service}
        pending={save.pending}
        error={save.error}
        fieldErrors={fieldErrors}
        onSubmit={submitService}
        onClose={closeForm}
      />

      <DependencyFormModal
        open={depFormOpen}
        services={serviceList}
        pending={edgeAction.pending}
        error={edgeAction.error}
        fieldErrors={fieldErrors}
        onSubmit={submitDependency}
        onClose={() => { setDepFormOpen(false); setFieldErrors({}); edgeAction.clearError(); }}
      />

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.kind === 'edge' ? 'Remove dependency link' : 'Delete service'}
        message={confirm?.kind === 'edge'
          ? `${nameOf(confirm.item.sourceServiceId)} will no longer depend on ${nameOf(confirm.item.dependsOnServiceId)}. Simulations already run keep their recorded blast radius.`
          : `“${confirm?.item?.name || ''}” and its recovery targets will be removed. This cannot be undone — simulations and drills that reference it are refused by the API rather than edited.`}
        confirmLabel={confirm?.kind === 'edge' ? 'Remove link' : 'Delete service'}
        pending={remove.pending}
        error={remove.error}
        onConfirm={runConfirm}
        onCancel={() => { setConfirm(null); remove.clearError(); }}
      />
    </div>
  );
}

/** One column of the detail panel: related services as clickable chips. */
function RefList({ title, items = [], empty, onSelect }) {
  return (
    <div className="rounded-lg border border-line/70 bg-ink/30 p-[var(--s2)]">
      <p className="text-[0.65rem] font-bold uppercase tracking-wider text-faint">
        {title} <span className="text-fog">({items.length})</span>
      </p>
      {items.length === 0 ? (
        <p className="mt-2 text-xs leading-relaxed text-muted">{empty}</p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {items.map((ref) => {
            const id = idOf(ref);
            return (
              <li key={id}>
                <button
                  type="button"
                  className="rounded-full border border-line bg-elevated px-2.5 py-1 text-xs font-semibold text-fog transition-colors hover:border-brand/60 hover:text-brand"
                  onClick={() => onSelect(id)}
                >
                  {ref?.name || 'Unknown service'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

