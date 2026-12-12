import { useCallback, useEffect, useRef, useState } from 'react';

// Loads now and every intervalMs (0 = once). Answers that arrive after deps changed are ignored.
// Polling keeps the three panes in step without websockets; 2 s is enough for a demo.
export function usePoll(load, deps, intervalMs = 0) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const loadRef = useRef(load);
  loadRef.current = load;
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const mine = generation.current;
    try {
      const data = await loadRef.current();
      if (mine === generation.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (mine === generation.current) setState((s) => ({ ...s, error, loading: false }));
    }
  }, []);

  useEffect(() => {
    generation.current += 1;
    setState({ data: null, error: null, loading: true });
    refresh();
    if (!intervalMs) return undefined;
    const timer = setInterval(refresh, intervalMs);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, intervalMs, refresh]);

  return { ...state, refresh };
}
