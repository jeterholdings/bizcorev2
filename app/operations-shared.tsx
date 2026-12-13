"use client";
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
export const formatDate = (v: string | null | undefined) =>
  v
    ? new Date(v).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "Not available";
export const currency = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    cents / 100,
  );
export type OperationalCall = <T = unknown>(
  action: string,
  body?: unknown,
) => Promise<T | null>;
export function useOperations<T>(
  businessId: string,
  resource: string,
  query = "",
) {
  const [data, setData] = useState<T | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const r = await fetch(
        `/api/operations/${resource}${query ? `?${query}` : ""}`,
        {
          headers: { "X-BizCore-Business": businessId },
          cache: "no-store",
          signal,
        },
      );
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? "Unable to load this workspace");
      setData(body as T);
    },
    [businessId, resource, query],
  );
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);
    load(controller.signal)
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load]);
  const call: OperationalCall = async <TValue,>(
    action: string,
    body?: unknown,
  ) => {
    if (busy) return null;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch(`/api/operations/${action}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-BizCore-Business": businessId,
        },
        body: JSON.stringify(body ?? {}),
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error ?? "The change was not saved");
      await load();
      setNotice(
        result.status
          ? `Recorded outcome: ${result.status}. ${result.error ?? ""}`
          : "Changes saved. The view reflects the latest recorded state.",
      );
      return result as TValue;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const reload = async () => {
    setLoading(true);
    setError("");
    try {
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };
  return { data, loading, busy, error, notice, call, reload };
}
export function OperationsFrame({
  title,
  description,
  loading,
  error,
  notice,
  retry,
  children,
  actions,
}: {
  title: string;
  description: string;
  loading: boolean;
  error: string;
  notice: string;
  retry: () => void;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="operations-workspace">
      <header className="crm-header">
        <div>
          <span className="crm-eyebrow">BUSINESS OPERATIONS</span>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        <div className="row">
          {actions}
          <button disabled={loading} onClick={retry}>
            Refresh
          </button>
        </div>
      </header>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="info" role="status">
          {notice}
        </div>
      )}
      {loading ? (
        <section className="panel padded" role="status" aria-live="polite">
          Loading current business records…
        </section>
      ) : (
        children
      )}
    </div>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
export function Badge({ children }: { children: ReactNode }) {
  return <span className="badge">{children}</span>;
}
