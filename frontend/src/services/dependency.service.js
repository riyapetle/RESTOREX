/**
 * services/dependency.service.js — /api/dependencies.
 * An edge is `sourceServiceId → dependsOnServiceId` = "source depends on
 * dependsOn". Failure of B affects whoever depends on B, so the graph viewer
 * draws edges in that direction and the blast radius (backend) walks
 * dependents.
 *   GET    /dependencies          → { count, dependencies }
 *   GET    /dependencies/graph    → { nodes, edges }
 *   POST   /dependencies          → { dependency }   409 self/duplicate/cycle
 *   DELETE /dependencies/:id      → 204
 */
import api, { request } from './api.js';

export function listDependencies(params = {}) {
  return request(api.get('/dependencies', { params }));
}

export function fetchGraph() {
  return request(api.get('/dependencies/graph'));
}

export function createDependency(payload) {
  return request(api.post('/dependencies', payload));
}

export function deleteDependency(id) {
  return request(api.delete(`/dependencies/${id}`));
}
