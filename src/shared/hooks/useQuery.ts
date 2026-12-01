import { useCallback, useEffect, useRef, useState } from "react";
import { EVENTS, useDataChanged, useTauriEvent, type Domain } from "@/shared/api/events";
import { errorMessage } from "@/shared/api/ipc";

/**
 * Loads data from the backend and re-loads it whenever any window reports a
 * change in one of `domains` (or the day rolls over).
 */
export function useQuery<T>(loader: () => Promise<T>, domains: Domain[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const reload = useCallback(async () => {
    try {
      setData(await loaderRef.current());
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);
  useDataChanged(domains, () => void reload());
  useTauriEvent(EVENTS.dayChanged, () => void reload());

  return { data, error, reload, setData };
}
