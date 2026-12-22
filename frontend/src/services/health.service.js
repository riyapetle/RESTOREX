/**
 * services/health.service.js — one function per backend health call.
 * Components should call this, never axios directly.
 */
import api from './api.js';

/** @returns {Promise<{status:string, database:string, uptime:string, timestamp:string}>} */
export async function fetchHealth() {
  const { data } = await api.get('/health');
  return data;
}
