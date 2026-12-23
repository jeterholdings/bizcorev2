"use client";
import { useEffect, useState, useRef } from "react";
export function useCeoRead<T>(businessId: string, path: string) {
  const [refresh, setRefresh] = useState(0);
  const key = `${businessId}:${path}:${refresh}`;
  const [state, setState] = useState<{
    key: string;
    data: T | null;
    error: string;
    loading: boolean;
  }>({ key: "", data: null, error: "", loading: true });
  const generation = useRef(0);
  useEffect(() => {
    const abort = new AbortController(),
      version = ++generation.current;
    setState({ key, data: null, error: "", loading: true });
    void (async () => {
      try {
        const r = await fetch(`/api/operations/${path}`, {
          headers: { "X-BizCore-Business": businessId },
          cache: "no-store",
          signal: abort.signal,
        });
        const data = await r.json();
        if (!r.ok)
          throw Error(
            data.error || "ATD is unavailable. Refresh to try again.",
          );
        if (!abort.signal.aborted && version === generation.current)
          setState({ key, data, loading: false, error: "" });
      } catch (error) {
        if (!abort.signal.aborted && version === generation.current)
          setState({
            key,
            data: null,
            loading: false,
            error: (error as Error).message,
          });
      }
    })();
    return () => abort.abort();
  }, [key, path, businessId]);
  return {
    data: state.key === key ? state.data : null,
    loading: state.key !== key || state.loading,
    error: state.key === key ? state.error : "",
    refresh: () => setRefresh((v) => v + 1),
  };
}
