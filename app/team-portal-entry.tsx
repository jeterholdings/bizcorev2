"use client";
import { useEffect, useState } from "react";
import { PageHero } from "./page-hero";
import { TeamPortalWorkspace } from "./team-portal-workspace";
export function TeamPortalEntry() {
  const [context, setContext] = useState<{
    businessId: string;
    businessName: string;
    portalOnly: boolean;
    user: { name: string };
  } | null>(null);
  const [requestedSection, setRequestedSection] = useState("Home");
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
      <PageHero
        compact
        title={context?.businessName ?? "Team portal"}
        eyebrow="BizCore · Team portal"
        welcome={
          context
            ? `Welcome back, ${context.user.name.split(" ")[0]}`
            : "Welcome to your workspace"
        }
        description="Your clients, your work, your next step."
        primary={{
          label: "View my clients",
          icon: "arrow",
          onClick: () =>
            document
              .querySelector<HTMLElement>(".portal-workspace button")
              ?.click(),
        }}
        secondary={
          context && !context.portalOnly
            ? {
                label: "Management workspace",
                icon: "grid",
                onClick: () => window.location.assign("/"),
              }
            : {
                label: "Sign out",
                onClick: async () => {
                  await fetch("/api/logout", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: "{}",
                  });
                  window.location.assign("/");
                },
              }
        }
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {context ? (
        <TeamPortalWorkspace
          requestedSection={requestedSection}
          businessId={context.businessId}
        />
      ) : (
        !error && <p role="status">Loading your portal…</p>
      )}
    </main>
  );
}
