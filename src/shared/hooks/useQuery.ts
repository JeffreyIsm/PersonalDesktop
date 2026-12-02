import { useCallback, useEffect, useRef, useState } from "react";
import { EVENTS, useDataChanged, useTauriEvent, type Domain } from "@/shared/api/events";
import { errorMessage } from "@/shared/api/ipc";

/**
 * Loads data from the backend and re-loads it whenever any window reports a
 * change in one of `domains`, the day rolls over, or a value in `deps` changes
 * (e.g. the month a calendar shows). Only the newest request's result is kept,
 * so a slow earlier response can never overwrite a newer one.
 */
export function useQuery<T>(loader: () => Promise<T>, domains: Domain[], deps: readonly unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    try {
      const value = await loaderRef.current();
      if (id !== latest.current) return;
      setData(value);
      setError(null);
    } catch (e) {
      if (id === latest.current) setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void reload();
    // `deps` is the caller's list; its length is fixed per call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload, ...deps]);
  useDataChanged(domains, () => void reload());
  useTauriEvent(EVENTS.dayChanged, () => void reload());

  return { data, error, reload, setData };
}
