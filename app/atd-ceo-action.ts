"use client";
import { useEffect, useRef, useState } from "react";
import type { CeoWorkspaceView, WorkspaceOperation } from "@/lib/atd-workspace";
export function useCeoAction(
  businessId: string,
  view: CeoWorkspaceView | null,
  refresh: () => void,
) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [receipt, setReceipt] = useState<{
      id: string;
      status: string;
      commandId: string;
    } | null>(null);
  const lock = useRef(false),
    mounted = useRef(true),
    pending = useRef<Record<string, unknown> | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const request = async (path: string, body: unknown) => {
    const r = await fetch(`/api/operations/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BizCore-Business": businessId,
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const d = await r.json();
    if (!r.ok)
      throw Object.assign(Error(d.error || "ATD did not confirm this action"), {
        status: r.status,
      });
    return d;
  };
  const execute = async (body: Record<string, unknown>) => {
    const result = await request("ceo-command", body);
    if (mounted.current) {
      setReceipt(result);
      setNotice(`ATD outcome: ${result.status}.`);
      if (["Confirmed", "Rejected"].includes(result.status)) {
        pending.current = null;
        if (body.operation !== "ceo.training.prepare") refresh();
      } else
        setError(
          result.error ||
            "Reconcile the source receipt before creating another intent.",
        );
    }
    return result;
  };
  const send = async (
    operation: WorkspaceOperation,
    targetId: string,
    input: unknown,
  ) => {
    if (!view || lock.current) return null;
    if (pending.current)
      throw Error("Reconcile the previous action before starting another one.");
    if (!view.operations.includes(operation))
      throw Error("Your ATD grant does not authorize this action.");
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const body = {
      operation,
      targetId,
      input,
      identity: view.identity,
      commandId: crypto.randomUUID(),
    };
    pending.current = body;
    try {
      return await execute(body);
    } catch (e) {
      if (
        [400, 401, 403, 404, 413, 415, 422, 429].includes(
          (e as { status?: number }).status ?? 0,
        )
      )
        pending.current = null;
      if (mounted.current) setError((e as Error).message);
      return null;
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const reconcile = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      // A lost BFF response is recovered with the same intent ID, never a fresh command.
      const current =
        receipt ?? (pending.current ? await execute(pending.current) : null);
      if (!current) return;
      const result = await request("ceo-reconcile", { id: current.id });
      if (mounted.current) {
        setReceipt(result);
        setNotice(`ATD outcome: ${result.status}.`);
        if (["Confirmed", "Rejected"].includes(result.status)) {
          pending.current = null;
          refresh();
        } else
          setError(
            "ATD has not confirmed the outcome. Inspect source state before creating another intent.",
          );
      }
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  return {
    busy,
    error,
    notice,
    receipt,
    send,
    reconcile,
    blocked: busy || Boolean(pending.current),
  };
}
