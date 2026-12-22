/**
 * services/drill.service.js — /api/drills (recovery drills).
 * EVERY drill route needs a signed-in engineer/admin (routes/drill.routes.js
 * does `router.use(authenticate, authorize('engineer','admin'))`), so these
 * calls fail with 401 until the user signs in.
 *   POST   /drills                     → { drill }   (from a completed simulation)
 *   GET    /drills?status=             → { count, drills }
 *   GET    /drills/:id                 → { drill }
 *   PATCH  /drills/:id/checklist       → { drill }   (only while in_progress)
 *   PATCH  /drills/:id/evidence        → { drill, score }
 *   POST   /drills/:id/complete        → { drill }   (estimatedDataLoss required)
 *   GET    /drills/:id/score           → { drillId, score, note }
 *   GET    /drills/:id/report          → { report }  (409 while in progress)
 *   DELETE /drills/:id                 → 204         (admin)
 */
import api, { request } from './api.js';

export function listDrills(params = {}) {
  return request(api.get('/drills', { params }));
}

export function getDrill(id) {
  return request(api.get(`/drills/${id}`));
}

export function startDrill(payload) {
  return request(api.post('/drills', payload));
}

/** steps: [{ label, status: 'pending'|'completed'|'failed' }] */
export function updateChecklist(id, checklistSteps) {
  return request(api.patch(`/drills/${id}/checklist`, { checklistSteps }));
}

/** Evidence is what the score follows — backup / dependency / documentation. */
export function updateEvidence(id, evidence) {
  return request(api.patch(`/drills/${id}/evidence`, evidence));
}

export function completeDrill(id, payload) {
  return request(api.post(`/drills/${id}/complete`, payload));
}

export function fetchScore(id) {
  return request(api.get(`/drills/${id}/score`));
}

export function fetchReport(id) {
  return request(api.get(`/drills/${id}/report`));
}

export function deleteDrill(id) {
  return request(api.delete(`/drills/${id}`));
}
