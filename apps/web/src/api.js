import { useCallback, useEffect, useRef, useState } from 'react';

export class ApiFailure extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// Calls the transfer service (proxied at /api by Vite). Throws ApiFailure on { error != 0 }.
export async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiFailure(504, 'The transfer service is not answering. Start everything with npm run dev.');
  }
  const json = await response.json().catch(() => null);
  if (!json) throw new ApiFailure(504, 'The transfer service is not answering. Start everything with npm run dev.');
  if (json.error !== 0) throw new ApiFailure(json.error, json.message);
  return json.data;
}

// Loads now and every intervalMs (0 = once). Ignores answers that arrive after deps changed.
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
