/**
 * services/analytics.service.js — /api/analytics (public aggregates).
 *   GET /analytics/overview  → { services:{ total, byStatus, byType,
 *                            isolatedCount, avgRtoMinutes, avgRpoMinutes },
 *                            dependencies:{ total }, simulations:{ total },
 *                            drills:{ byStatus, completedWithScore,
 *                                     avgReadinessScore }, generatedAt }
 *   GET /analytics/readiness → { count, readiness:[{ serviceId, name, type,
 *                            status, rto, rpo, drillsScored,
 *                            avgReadinessScore, lastDrillScore, lastDrillAt }] }
 *                            worst-first; a null score means untested, not 0.
 */
import api, { request } from './api.js';

export function fetchOverview() {
  return request(api.get('/analytics/overview'));
}

export function fetchReadiness() {
  return request(api.get('/analytics/readiness'));
}
