"use client";
import { useEffect, useState } from "react";
import { TeamPortalWorkspace } from "./team-portal-workspace";
export function TeamPortalEntry() {
  const [context, setContext] = useState<{
    businessId: string;
    businessName: string;
    portalOnly: boolean;
    user: { name: string };
  } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const businessId = new URLSearchParams(window.location.search).get(
      "businessId",
    );
    const controller = new AbortController();
    fetch(
      `/api/portal-context${businessId ? `?businessId=${encodeURIComponent(businessId)}` : ""}`,
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (r) => {
        if (r.status === 401) {
          window.location.assign("/");
          return;
        }
        const body = await r.json();
        if (!r.ok) throw new Error(body.error);
        setContext(body);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, []);
  return (
    <main className="portal-shell">
      <header className="crm-header">
        <div>
          <span className="crm-eyebrow">BIZCORE · TEAM PORTAL</span>
          <h1>{context?.businessName ?? "Team portal"}</h1>
          <p>{context?.user.name}</p>
        </div>
        <div className="row">
          {context && !context.portalOnly && (
            <a href="/">Management workspace</a>
          )}
          <button
            onClick={async () => {
              await fetch("/api/logout", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: "{}",
              });
              window.location.assign("/");
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {context ? (
        <TeamPortalWorkspace businessId={context.businessId} />
      ) : (
        !error && <p role="status">Loading your portal…</p>
      )}
    </main>
  );
}
