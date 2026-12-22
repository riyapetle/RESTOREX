/**
 * utils/constants.js — app-wide constants so paths, enum labels and status
 * colours are defined once. Mirrors the enums the backend accepts (models/*.js
 * and utils/failureScenarios.js) — keep the two in step if a backend enum
 * changes. No data lives here, only labels and colours.
 */
import {
  LayoutDashboard,
  Network,
  Zap,
  ClipboardCheck,
  BarChart3,
  FileText,
} from 'lucide-react';

export const APP_NAME = 'RESTOREX';
export const APP_TAGLINE = 'Disaster Recovery Intelligence';

export const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

/** localStorage key for the JWT (see hooks/useAuth.jsx) */
export const TOKEN_KEY = 'restorex.token';
export const USER_KEY = 'restorex.user';

export const NAV_LINKS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/infrastructure', label: 'Infrastructure', icon: Network },
  { to: '/simulations', label: 'Simulations', icon: Zap },
  { to: '/drills', label: 'Recovery Drills', icon: ClipboardCheck, needsAuth: true },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/reports', label: 'Reports', icon: FileText, needsAuth: true },
];

/* ---- service enums (models/Service.js) ----------------------------------- */
export const SERVICE_TYPES = [
  'frontend', 'backend', 'database', 'storage', 'authentication', 'payment',
];

export const SERVICE_STATUSES = ['healthy', 'warning', 'failed'];

export const SERVICE_TYPE_LABELS = {
  frontend: 'Frontend',
  backend: 'Backend API',
  database: 'Database',
  storage: 'Storage',
  authentication: 'Authentication',
  payment: 'Payment',
};

/* ---- status → badge tone (see components/StatusBadge.jsx) ---------------- */
export const SERVICE_STATUS_TONES = {
  healthy: 'ok',
  warning: 'warn',
  failed: 'fail',
};

export const DRILL_STATUS_TONES = {
  scheduled: 'info',
  in_progress: 'warn',
  completed: 'ok',
  failed: 'fail',
};

export const DRILL_STATUS_LABELS = {
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
  failed: 'Failed',
};

export const STEP_STATUS_LABELS = {
  pending: 'Pending',
  completed: 'Completed',
  failed: 'Failed',
};

export const DEP_VERIFICATION_LABELS = {
  recovered: 'Recovered',
  partial: 'Partial',
  failed: 'Failed',
  not_verified: 'Not verified',
};

export const DEP_VERIFICATION_OPTIONS = [
  'recovered', 'partial', 'failed', 'not_verified',
];

/* ---- service type → the scenario it usually fails with --------------------
   Mirrors SERVICE_TYPE_TO_FAILURE in backend/utils/failureScenarios.js. Used only
   to pre-select an option in the form; the API list stays the authority. */
export const SERVICE_TYPE_TO_FAILURE = {
  database: 'database_failure',
  backend: 'backend_api_failure',
  storage: 'storage_failure',
  frontend: 'application_service_failure',
  authentication: 'application_service_failure',
  payment: 'application_service_failure',
};

/* ---- blast-radius severity (utils/graph.js) ------------------------------ */
export const SEVERITY_LABELS = {
  none: 'No impact',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export const SEVERITY_TONES = {
  none: 'info',
  low: 'ok',
  medium: 'warn',
  high: 'fail',
  critical: 'crit',
};

/* ---- readiness score rubric (utils/recoveryScore.js) --------------------- */
export const SCORE_RUBRIC =
  'Backup restoration 25 · checklist completion 20 · dependency recovery 20 · '
  + 'RTO achievement 20 · documentation 15. Points follow saved evidence only.';

/** Score → tone used by rings, bars and badges. */
export function scoreTone(score) {
  if (score == null) return 'info';
  if (score >= 85) return 'ok';
  if (score >= 65) return 'warn';
  return 'fail';
}

/** Objective verdict strings come from the API as 'Passed'|'Failed'|'Not recorded'. */
export const OBJECTIVE_TONES = {
  Passed: 'ok',
  Failed: 'fail',
  'Not recorded': 'info',
};

/** Roles that may write (middleware/auth.js authorize lists). */
export const CAN_WRITE = ['engineer', 'admin'];
export const CAN_DELETE = ['admin'];

/** One disclaimer string, reused everywhere simulated numbers appear. */
export const SIMULATED_NOTE =
  'Simulated exercise — RESTOREX never stops, restarts or modifies real AWS or production resources.';
