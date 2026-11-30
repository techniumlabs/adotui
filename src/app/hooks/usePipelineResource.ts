import { useCallback, useEffect, useRef, useState } from "react";
import { PIPELINE_POLL_INTERVAL_MS } from "../constants";

type Resource<T> = { data: T | null; loading: boolean; error: string | null };

/** Mounted per target: late responses and timers are discarded on unmount. */
export function usePipelineResource<T>(
  load: () => Promise<T>,
  shouldPoll?: (value: T) => boolean,
) {
  const [resource, setResource] = useState<Resource<T>>({ data: null, loading: true, error: null });
  const loadRef = useRef(load);
  const pollRef = useRef(shouldPoll);
  const dataRef = useRef<T | null>(null);
  const runRef = useRef<() => void>(() => {});
  loadRef.current = load;
  pollRef.current = shouldPoll;

  useEffect(() => {
    let active = true;
    let inFlight = false;
    let pending = false;
    const run = () => {
      if (inFlight) { pending = true; return; }
      inFlight = true;
      setResource((current) => ({ ...current, loading: true, error: null }));
      void loadRef.current().then((data) => {
        if (!active) return;
        dataRef.current = data;
        setResource({ data, loading: false, error: null });
      }).catch((error: unknown) => {
        if (!active) return;
        setResource((current) => ({
          ...current,
          loading: false,
          error: error instanceof Error ? error.message : String(error),
        }));
      }).finally(() => {
        inFlight = false;
        if (active && pending) { pending = false; run(); }
      });
    };
    runRef.current = run;
    run();
    const timer = setInterval(() => {
      const current = dataRef.current;
      if (!inFlight && current !== null && pollRef.current?.(current)) run();
    }, PIPELINE_POLL_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(timer);
      runRef.current = () => {};
    };
  }, []);

  const reload = useCallback(() => runRef.current(), []);
  return { ...resource, reload };
}
