/**
 * hooks/useHealth.js — polls the backend health endpoint.
 * Returns { health, error, loading, refresh } so any page can show
 * API/database status without repeating fetch logic.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchHealth } from '../services/health.service.js';

const POLL_MS = 15000;

export function useHealth() {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const data = await fetchHealth();
      if (!mounted.current) return;
      setHealth(data);
      setError(null);
    } catch (err) {
      if (!mounted.current) return;
      setError(err.message);
      setHealth(null);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => {
      mounted.current = false;
      clearInterval(timer);
    };
  }, [refresh]);

  return { health, error, loading, refresh };
}
