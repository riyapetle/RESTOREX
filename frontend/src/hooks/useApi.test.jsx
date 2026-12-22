/**
 * src/hooks/useApi.test.jsx — the one fetch hook every page leans on.
 * These are the states a user actually sees, so they are asserted directly:
 * loading before data, "loaded empty" (data: []) distinct from "not loaded"
 * (data: null), a plain-string error from a normalised API failure, a slow
 * earlier response never winning over a newer one, and nothing being written
 * after the component unmounts.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useApi, useAction } from './useApi.js';

/** A promise the test decides when to settle, plus its resolve/reject. */
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

/** Let the hook's awaited fetcher continue, inside React's act queue. */
async function settle(fn) {
  await act(async () => {
    if (fn) fn();
    await null; // drain the microtask queue so state updates land
  });
}

const apiError = (message, extra = {}) => Object.assign(new Error(message), extra);

describe('useApi — the load cycle', () => {
  it('starts loading with no data, then holds whatever the API returned', async () => {
    const { result } = renderHook(() => useApi(() => Promise.resolve({ services: [1] })));
    expect(result.current.loading).toBe(true);
    expect(result.current.data).toBeNull(); // "not loaded yet", never a fake record
    await settle();
    expect(result.current.data).toEqual({ services: [1] });
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it('keeps an empty list empty, so a page can show its empty state', async () => {
    const { result } = renderHook(() => useApi(() => Promise.resolve([])));
    await settle();
    expect(result.current.data).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it('turns a normalised API failure into an error string and clears stale data', async () => {
    const { result, rerender } = renderHook(({ fail }) => useApi(() => (fail
      ? Promise.reject(apiError('Cannot reach the RESTOREX API. Is the backend running on port 5000?'))
      : Promise.resolve({ ok: true })), [fail]), { initialProps: { fail: false } });
    await settle();
    expect(result.current.data).toEqual({ ok: true });

    rerender({ fail: true });
    await settle();
    expect(result.current.error)
      .toBe('Cannot reach the RESTOREX API. Is the backend running on port 5000?');
    expect(result.current.data).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it('falls back to a generic message when the thrown thing has none', async () => {
    const { result } = renderHook(() => useApi(() => Promise.reject('boom')));
    await settle();
    expect(result.current.error).toBe('Request failed.');
  });

  it('refetches when a dependency changes, and on refresh()', async () => {
    const fetcher = vi.fn(() => Promise.resolve('x'));
    const { result, rerender } = renderHook(({ page }) => useApi(fetcher, [page]),
      { initialProps: { page: 1 } });
    await settle();
    expect(fetcher).toHaveBeenCalledTimes(1);

    rerender({ page: 2 });
    await settle();
    expect(fetcher).toHaveBeenCalledTimes(2);

    await settle(() => { result.current.refresh(); });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('never lets a slow earlier response overwrite a newer one', async () => {
    const first = deferred();
    const second = deferred();
    const queue = [first.promise, second.promise];
    const { result, rerender } = renderHook(({ n }) => useApi(() => queue[n - 1], [n]),
      { initialProps: { n: 1 } });
    await settle();

    rerender({ n: 2 }); // the first page is still in flight
    await settle();
    await settle(() => { second.resolve('newer'); });
    expect(result.current.data).toBe('newer');

    await settle(() => { first.resolve('stale'); }); // the old request lands last
    expect(result.current.data).toBe('newer');
    expect(result.current.loading).toBe(false);
  });

  it('renders nothing more once the component is gone', async () => {
    const d = deferred();
    const renders = [];
    const { unmount } = renderHook(() => {
      const state = useApi(() => d.promise, []);
      renders.push(state.data);
      return state;
    });
    await settle();
    const beforeUnmount = renders.length;

    unmount();
    await settle(() => { d.resolve('late'); });
    expect(renders.length).toBe(beforeUnmount); // the late reply updated nothing
  });

  it('reset() hides the error banner without refetching, setData() patches data', async () => {
    const fetcher = vi.fn(() => Promise.reject(apiError('Drill not found')));
    const { result } = renderHook(() => useApi(fetcher, []));
    await settle();
    expect(result.current.error).toBe('Drill not found');

    act(() => result.current.reset());
    expect(result.current.error).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1); // no silent refetch

    act(() => result.current.setData({ name: 'edited' }));
    expect(result.current.data).toEqual({ name: 'edited' });
  });
});

describe('useAction — save/delete buttons', () => {
  it('reports pending while the action runs, then hands the result to onDone', async () => {
    const d = deferred();
    const onDone = vi.fn();
    const { result } = renderHook(() => useAction());
    let started;
    act(() => { started = result.current.run(() => d.promise, { onDone }); });
    expect(result.current.pending).toBe(true);
    expect(result.current.error).toBeNull();

    await settle(() => { d.resolve({ drill: { _id: '1' } }); });
    await expect(started).resolves.toEqual({ ok: true, result: { drill: { _id: '1' } } });
    expect(onDone).toHaveBeenCalledWith({ drill: { _id: '1' } });
    expect(result.current.pending).toBe(false);
  });

  it('returns the API message plus fieldErrors so a form can mark its inputs', async () => {
    const { result } = renderHook(() => useAction());
    let outcome;
    await settle(async () => {
      outcome = await result.current.run(() => Promise.reject(apiError('Validation failed', {
        status: 400,
        fieldErrors: { name: 'Service name is required' },
      })));
    });
    expect(outcome).toEqual({
      ok: false, error: 'Validation failed', fieldErrors: { name: 'Service name is required' },
    });
    expect(result.current.error).toBe('Validation failed');
    expect(result.current.pending).toBe(false);

    act(() => result.current.clearError());
    expect(result.current.error).toBeNull();
  });

  it('says something usable when the action threw a bare string', async () => {
    const { result } = renderHook(() => useAction());
    let outcome;
    await settle(async () => { outcome = await result.current.run(() => Promise.reject('nope')); });
    expect(outcome.error).toBe('Action failed.');
    expect(outcome.fieldErrors).toEqual({});
  });
});
