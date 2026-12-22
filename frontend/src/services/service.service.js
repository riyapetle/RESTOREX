/**
 * services/service.service.js — /api/services (infrastructure register).
 * Read shapes (controllers/service.controller.js):
 *   GET    /services      → { count, services: [Service] }
 *   GET    /services/:id  → { service, dependsOn: [], dependents: [] }
 *   POST   /services      → { service }              (engineer | admin)
 *   PATCH  /services/:id  → { service }              (engineer | admin)
 *   DELETE /services/:id  → 204                      (admin; 409 while edges
 *                                                      still reference it)
 */
import api, { request } from './api.js';

export function listServices(params = {}) {
  return request(api.get('/services', { params }));
}

export function getService(id) {
  return request(api.get(`/services/${id}`));
}

export function createService(payload) {
  return request(api.post('/services', payload));
}

export function updateService(id, patch) {
  return request(api.patch(`/services/${id}`, patch));
}

export function deleteService(id) {
  return request(api.delete(`/services/${id}`));
}
