"use client";

import { useEffect, useRef, useState } from "react";
import { restoreInputs } from "./persisted-inputs";

/**
 * useState for the calculators' inputs, with the values kept in this browser.
 * The first render uses the defaults so server and client markup agree, then
 * the stored values load in an effect.
 */
export function usePersistedInputs<T extends object>(
  storageKey: string,
  initial: T,
): [T, (updater: (prev: T) => T) => void, () => void] {
  const [value, setValue] = useState<T>(initial);
  const hydrated = useRef(false);

  useEffect(() => {
    try {
      // Reading browser storage after mount keeps the first render identical on
      // server and client, so there is nothing to hydrate-mismatch. The rule
      // below targets derived state, not a one-time read of an external store.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setValue(restoreInputs(initial, window.localStorage.getItem(storageKey)));
    } catch {
      // Private mode or a blocked storage API: keep the defaults.
    }
    hydrated.current = true;
  }, [storageKey, initial]);

  useEffect(() => {
    if (!hydrated.current) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(value));
    } catch {
      // Storage full or blocked: the tool still works, it just forgets.
    }
  }, [storageKey, value]);

  const reset = () => {
    setValue(initial);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Storage blocked: the fields still clear for this visit.
    }
  };

  return [value, setValue, reset];
}
