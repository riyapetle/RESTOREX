/**
 * services/simulation.service.js — /api/simulations (failure simulation +
 * blast radius). Every run is a software simulation: the response carries
 * `impact.environment === "simulated"` and `impact.note`, which the UI shows.
 *   GET  /simulations/scenarios   → { note, scenarios: [...] }   (public)
 *   POST /simulations             → { simulation, impact }       (engineer|admin)
 *   GET  /simulations             → { count, simulations }
 *   GET  /simulations/:id         → { simulation }
 *   GET  /simulations/:id/impact  → { simulationId, impact, directlyAffected,
 *                                     indirectlyAffected, affectedServices }
 *   DELETE /simulations/:id       → 204                          (admin)
 */
import api, { request } from './api.js';

export function fetchScenarios() {
  return request(api.get('/simulations/scenarios'));
}

export function runSimulation(payload) {
  return request(api.post('/simulations', payload));
}

export function listSimulations(params = {}) {
  return request(api.get('/simulations', { params }));
}

export function getSimulation(id) {
  return request(api.get(`/simulations/${id}`));
}

export function getSimulationImpact(id) {
  return request(api.get(`/simulations/${id}/impact`));
}

export function deleteSimulation(id) {
  return request(api.delete(`/simulations/${id}`));
}
