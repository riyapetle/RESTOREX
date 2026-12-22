/**
 * scripts/demo-data.mjs — the demo seed dataset, as plain data.
 *
 * Clearly labelled demo content: every service name starts with "demo-",
 * every account ends in "@restorex.demo", and every simulation/drill keeps
 * environment: 'simulated'. Nothing here describes real infrastructure —
 * the RTO/RPO figures are invented so the UI has something to show.
 *
 * This module only describes the dataset; scripts/seed-demo.mjs writes it to
 * MongoDB and reuses the app's own graph and scoring code so the computed
 * blast radius and readiness scores are the same ones the API would produce.
 */
export const DEMO_PASSWORD = 'DemoPass123!';

export const DEMO_USERS = [
  { name: 'Demo Admin', email: 'admin@restorex.demo', role: 'admin' },
  { name: 'Demo Engineer', email: 'engineer@restorex.demo', role: 'engineer' },
  { name: 'Demo Viewer', email: 'viewer@restorex.demo', role: 'viewer' },
];

/** 8 services. rto/rpo are in minutes and are invented demo targets. */
export const DEMO_SERVICES = [
  { key: 'storefront', name: 'demo-web-storefront', type: 'frontend', status: 'healthy', rto: 30, rpo: 15, description: 'Demo storefront the customer sees.' },
  { key: 'checkout', name: 'demo-checkout-api', type: 'backend', status: 'healthy', rto: 45, rpo: 15, description: 'Demo cart and checkout endpoint.' },
  { key: 'orders', name: 'demo-orders-api', type: 'backend', status: 'healthy', rto: 60, rpo: 30, description: 'Demo order lifecycle service.' },
  { key: 'auth', name: 'demo-auth-service', type: 'authentication', status: 'warning', rto: 30, rpo: 5, description: 'Demo login and session issuing.' },
  { key: 'postgres', name: 'demo-primary-postgres', type: 'database', status: 'healthy', rto: 90, rpo: 10, description: 'Demo primary relational store.' },
  { key: 'media', name: 'demo-media-bucket', type: 'storage', status: 'healthy', rto: 240, rpo: 60, description: 'Demo object storage for product images.' },
  { key: 'payments', name: 'demo-payments-gateway', type: 'payment', status: 'failed', rto: 120, rpo: 5, description: 'Demo card authorisation gateway.' },
  { key: 'search', name: 'demo-search-index', type: 'backend', status: 'healthy', rto: 480, rpo: 360, description: 'Demo product search index.' },
];

/** 10 dependency edges: [dependent, dependsOn] — failure flows right to left. */
export const DEMO_EDGES = [
  ['storefront', 'checkout'],
  ['storefront', 'auth'],
  ['storefront', 'search'],
  ['storefront', 'media'],
  ['checkout', 'orders'],
  ['checkout', 'postgres'],
  ['checkout', 'auth'],
  ['orders', 'postgres'],
  ['orders', 'payments'],
  ['search', 'postgres'],
];

/** 4 simulation runs, spread back in time so history charts have a spread. */
export const DEMO_SIMULATIONS = [
  { key: 'sim-postgres', service: 'postgres', failureType: 'database_failure', daysAgo: 21 },
  { key: 'sim-payments', service: 'payments', failureType: 'backend_api_failure', daysAgo: 14 },
  { key: 'sim-auth', service: 'auth', failureType: 'network_disruption', daysAgo: 7 },
  { key: 'sim-media', service: 'media', failureType: 'storage_failure', daysAgo: 2 },
];

/**
 * 4 drills over those runs. `steps` is a per-index override of the template
 * checklist outcome; anything not listed stays pending. Evidence is only what
 * the team would have recorded — the score is computed from it, never typed in.
 */
export const DEMO_DRILLS = [
  {
    key: 'sim-postgres', status: 'completed', recoveryMinutes: 74, dataLossMinutes: 6, hoursSpent: 2,
    steps: { 0: 'completed', 1: 'completed', 2: 'completed', 3: 'completed', 4: 'completed', 5: 'completed' },
    evidence: {
      restored: true, backupRef: 'demo-snapshot-postgres-day-21', integrityVerified: true,
      docs: {
        summary: 'Demo drill: primary store failed over to the replica and was restored from the day-21 snapshot.',
        actionsLog: 'Promoted the read replica, restored the two missing tables from the snapshot, then repointed the demo APIs.',
        lessonsLearned: 'Snapshot restore took longer than the runbook claims — rehearse the restore step separately.',
      },
    },
  },
  {
    key: 'sim-payments', status: 'completed', recoveryMinutes: 168, dataLossMinutes: 34, hoursSpent: 4,
    steps: { 0: 'completed', 1: 'completed', 2: 'failed', 3: 'completed', 4: 'completed' },
    evidence: {
      restored: true, backupRef: 'demo-snapshot-payments-day-14', integrityVerified: false,
      docs: {
        summary: 'Demo drill: gateway outage recovered, but past the 120 minute RTO target.',
        actionsLog: 'Failover to the secondary gateway started late because the on-call rotation was unclear.',
        lessonsLearned: 'Write the secondary-gateway failover command into the runbook and shorten the escalation path.',
      },
    },
  },
  {
    key: 'sim-auth', status: 'failed', recoveryMinutes: 96, dataLossMinutes: 41, hoursSpent: 3,
    steps: { 0: 'completed', 1: 'failed', 2: 'failed', 3: 'pending', 4: 'failed' },
    evidence: {
      restored: false, backupRef: '', integrityVerified: false,
      docs: { summary: 'Demo drill abandoned: session store could not be restored inside the exercise window.' },
    },
  },
  {
    key: 'sim-media', status: 'in_progress', steps: { 0: 'completed', 1: 'completed' },
  },
];
