/**
 * hooks/useApi.js — one fetch hook for every page.
 *
 *   const { data, error, loading, refresh, setData } = useApi(
 *     () => listServices({ status }),
 *     [status],            // re-fetch when these change
 *   );
 *
 * Handles: initial load, refetch on dependency change, out-of-order responses
 * (a slow earlier response never overwrites a newer one), unmount safety, and
 * `error` as a plain message string for ErrorState. `data` starts as `null` —
 * never a fake record — so a page can tell "not loaded yet" from "loaded,
 * empty".
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export function useApi(fetcher, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const aliveRef = useRef(true);
  const callRef = useRef(0);

  const run = useCallback(async () => {
    const call = ++callRef.current;
    setLoading(true);
    try {
      const result = await fetcherRef.current();
      if (!aliveRef.current || call !== callRef.current) return;
      setData(result);
      setError(null);
    } catch (err) {
      if (!aliveRef.current || call !== callRef.current) return;
      // the api layer normalises every failure to Error(message)
      setError(err?.message || 'Request failed.');
      setData(null);
    } finally {
      if (aliveRef.current && call === callRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    run();
    return () => {
      aliveRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  /** Clear the error banner without refetching (e.g. after closing a modal). */
  const reset = useCallback(() => {
    setError(null);
  }, []);

  return { data, error, loading, refresh: run, setData, reset, setError };
}

/** Run an async action with shared pending/error state for forms and buttons. */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const aliveRef = useRef(true);

  // StrictMode mounts effects twice in dev: the setup must set the ref back
  // to true, or the first cleanup leaves it false forever and the action's
  // onDone/error/pending reset would be silently skipped after every request.
  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const run = useCallback(async (action, { onDone } = {}) => {
    setPending(true);
    setError(null);
    try {
      const result = await action();
      if (aliveRef.current && onDone) onDone(result);
      return { ok: true, result };
    } catch (err) {
      const normalised = err?.message || 'Action failed.';
      if (aliveRef.current) setError(normalised);
      return { ok: false, error: normalised, fieldErrors: err?.fieldErrors || {} };
    } finally {
      if (aliveRef.current) setPending(false);
    }
  }, []);

  return { run, pending, error, clearError: () => setError(null) };
}
