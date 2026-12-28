'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * A view preference remembered in this browser.
 *
 * The server and the first client render use `initial`; `loaded` says when the
 * stored value is in place, so nothing overwrites it before it has been read.
 */
export function useStored<T>(
  key: string,
  initial: T,
): [T, (next: T | ((current: T) => T)) => void, boolean] {
  const [state, setState] = useState({ value: initial, loaded: false });

  useEffect(() => {
    let value = initial;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) value = JSON.parse(raw) as T;
    } catch {
      // Blocked or corrupt storage: the default still works.
    }
    setState({ value, loaded: true });
    // `initial` is only the fallback: a new literal per render must not reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const set = useCallback(
    (next: T | ((current: T) => T)) =>
      setState((current) => {
        const value =
          typeof next === 'function' ? (next as (current: T) => T)(current.value) : next;
        try {
          window.localStorage.setItem(key, JSON.stringify(value));
        } catch {
          // Non-fatal: the preference simply is not remembered.
        }
        return { value, loaded: current.loaded };
      }),
    [key],
  );

  return [state.value, set, state.loaded];
}
