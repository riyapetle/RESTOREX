/**
 * utils/failureScenarios.js — the predefined failure scenarios a user can
 * simulate, and the recovery-checklist template each one generates.
 *
 * SAFETY: every scenario here is a CONTROLLED SOFTWARE SIMULATION. RESTOREX
 * never stops, deletes or reboots real AWS / production resources. These
 * labels only drive the impact graph calculation and the drill checklist.
 */

const FAILURE_TYPES = [
  'database_failure',
  'backend_api_failure',
  'storage_failure',
  'network_disruption',
  'application_service_failure',
];

const SCENARIOS = {
  database_failure: {
    label: 'Database failure',
    description: 'Simulate the database going down and every service that depends on it losing its data layer.',
    checklist: [
      'Detect and confirm the database outage',
      'Notify on-call DB owner and stakeholders',
      'Promote replica or provision replacement instance',
      'Restore data from latest snapshot / backup',
      'Verify data integrity and connection pools',
      'Repoint application connections and monitor queries',
    ],
  },
  backend_api_failure: {
    label: 'Backend API failure',
    description: 'Simulate the backend API becoming unavailable to every caller that depends on it.',
    checklist: [
      'Detect and confirm the API outage',
      'Notify service owner and downstream teams',
      'Roll back or restart the failing API deployment',
      'Scale out replacement instances',
      'Run smoke tests against critical endpoints',
      'Re-enable traffic and monitor error rates',
    ],
  },
  storage_failure: {
    label: 'Storage failure',
    description: 'Simulate object/block storage becoming unreadable for services that rely on it.',
    checklist: [
      'Detect and confirm the storage outage',
      'Notify storage owner and affected teams',
      'Switch to the failover storage bucket / volume',
      'Restore objects from the latest replication or backup',
      'Validate checksums and access permissions',
      'Reattach workloads and monitor read/write errors',
    ],
  },
  network_disruption: {
    label: 'Network disruption',
    description: 'Simulate a network partition isolating the service from everything that calls it.',
    checklist: [
      'Detect and confirm the network partition',
      'Notify network owner and affected service teams',
      'Verify DNS, routing tables and security groups',
      'Reroute traffic through the healthy AZ / region',
      'Confirm service-to-service connectivity',
      'Restore original routing and monitor latency',
    ],
  },
  application_service_failure: {
    label: 'Application service failure',
    description: 'Simulate an application-tier service crashing for all of its dependents.',
    checklist: [
      'Detect and confirm the service crash',
      'Notify the service owner',
      'Inspect crash logs and recent deployments',
      'Restart or roll back the service',
      'Verify health checks and key user journeys',
      'Reconnect traffic and monitor for regressions',
    ],
  },
};

// Which scenario fits a service automatically when the user does not pick one.
const SERVICE_TYPE_TO_FAILURE = {
  database: 'database_failure',
  backend: 'backend_api_failure',
  storage: 'storage_failure',
  frontend: 'application_service_failure',
  authentication: 'application_service_failure',
  payment: 'application_service_failure',
};

/** @returns {string|null} catalog entry id for a service type */
function defaultFailureTypeFor(serviceType) {
  return SERVICE_TYPE_TO_FAILURE[serviceType] || null;
}

/** True when failureType is one of the five predefined scenarios. */
function isFailureType(failureType) {
  return FAILURE_TYPES.includes(failureType);
}

/** Catalog entry (label, description, checklist) for a failure type. */
function getScenario(failureType) {
  return SCENARIOS[failureType] || null;
}

/** Checklist template labels for a failure type (null if unknown type). */
function checklistFor(failureType) {
  const scenario = getScenario(failureType);
  return scenario ? [...scenario.checklist] : null;
}

/** Public catalog for UIs: [{ failureType, label, description, checklistSteps }] */
function listScenarios() {
  return FAILURE_TYPES.map((failureType) => ({
    failureType,
    label: SCENARIOS[failureType].label,
    description: SCENARIOS[failureType].description,
    checklistSteps: SCENARIOS[failureType].checklist,
  }));
}

module.exports = {
  FAILURE_TYPES,
  SCENARIOS,
  defaultFailureTypeFor,
  isFailureType,
  getScenario,
  checklistFor,
  listScenarios,
};
