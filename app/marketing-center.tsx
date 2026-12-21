"use client";
import { formatDate } from "../lib/date-format";
import { usePageHeroActions } from "./page-hero";
import { previousResult } from "@/lib/marketing-results";
import { moduleEnabled } from "@/lib/workspace-capabilities";
import { canAction } from "@/lib/config";
import { useState } from "react";
import type { Workspace } from "@/lib/types";
import type { OpenRecord } from "./marketing-workspace";

export function MarketingCenter({
  data,
  page,
  open,
  navigate,
}: {
  data: Workspace;
  page: string;
  open: OpenRecord;
  navigate: (page: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [archived, setArchived] = useState(false);
  const audience = page === "Brand Portfolio",
    results = page === "Analytics & Insights";
  const heroActive = usePageHeroActions({
    primary: canAction(data.user, "Marketing", "create")
      ? {
          label: audience
            ? "New audience & offer"
            : results
              ? "Record result"
              : "New growth activity",
          icon: "plus",
          onClick: () => open(undefined, { module: page }),
        }
      : undefined,
    secondary: {
      label: "Content calendar",
      onClick: () => navigate("Content Calendar"),
    },
  });
  const records = data.records.filter(
    (r) => r.center === "Marketing" && r.archived === archived,
  );
  const activities = records.filter((r) => r.module === "Campaign Studio");
  const reports = records.filter((r) => r.module === "Analytics & Insights");
  const visible = (
    audience
      ? records.filter((r) => r.module === "Brand Portfolio")
      : results
        ? reports
        : activities
  ).filter((r) =>
    `${r.title} ${r.description} ${Object.values(r.fields).join(" ")}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <>
      <section className="panel function-panel">
        <h2>
          {audience
            ? "Understand your audience. Define your offer."
            : results
              ? "Measure outcomes with their supporting evidence."
              : "Plan growth around a clear outcome."}
        </h2>
        <p>
          {audience
            ? "Record customer needs, your offer, positioning, and relevant brand guidance. Customer relationships remain in Customers."
            : results
              ? "Compare the same measure across periods and activities. Values are reported observations; attribution depends on the recorded method and source."
              : "Campaigns, events, partnerships, and other activities share owners, deadlines, audiences, and outcomes. Channel tools support the activity."}
        </p>
        {canAction(data.user, "Marketing", "create") && !heroActive && (
          <button onClick={() => open(undefined, { module: page })}>
            {audience
              ? "New audience & offer"
              : results
                ? "Record result"
                : "New growth activity"}
          </button>
        )}
      </section>
      {!audience && !results && (
        <details className="function-tools">
          <summary>Materials, channels & scheduling</summary>
          <div className="row">
            {[
              "Content Studio",
              "Content Calendar",
              "Email Marketing",
              "Advertising & Growth",
              "Influencer Marketing",
              "Creative Library",
              "Marketing Tools",
            ]
              .filter((p) =>
                moduleEnabled(
                  data.businesses.find((b) => b.id === data.activeBusinessId)
                    ?.workspaceConfig,
                  p,
                ),
              )
              .map((p) => (
                <button key={p} onClick={() => navigate(p)}>
                  {p}
                </button>
              ))}
          </div>
        </details>
      )}
      <section className="panel function-panel">
        <div className="toolbar">
          <label>
            Search{" "}
            <input value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label>
            Show{" "}
            <select
              value={String(archived)}
              onChange={(e) => setArchived(e.target.value === "true")}
            >
              <option value="false">Current</option>
              <option value="true">Archived</option>
            </select>
          </label>
        </div>
        {!visible.length && (
          <p>No matching records. Create one to get started.</p>
        )}
        {visible.map((r) => (
          <article className="workflow-step" key={r.id}>
            <h3>{r.title}</h3>
            <p>{r.description}</p>
            <p>
              {r.status} ·{" "}
              {data.users.find((u) => u.id === r.ownerId)?.name ??
                "Owner unavailable"}
              {r.dueDate ? ` · Due ${formatDate(r.dueDate)}` : ""}
            </p>
            {audience ? (
              <>
                <p>Audience: {r.fields.audience}</p>
                <p>Needs: {r.fields.needs || "Not recorded"}</p>
                <p>Offer: {r.fields.offer || "Not recorded"}</p>
                <p>Positioning: {r.fields.positioning}</p>
              </>
            ) : results ? (
              <>
                <p>
                  {r.fields.period} ·{" "}
                  {r.fields.metric
                    ? `${r.fields.metric}: ${r.fields.actual ?? "Not recorded"} ${r.fields.unit ?? ""}`
                    : `Leads: ${r.fields.leads ?? "Not recorded"}; attributed revenue: ${r.fields.revenue ?? "Not recorded"} USD`}
                </p>
                <p>
                  Target: {r.fields.target ?? "Not recorded"} · Source:{" "}
                  {r.fields.source}
                </p>
                {previousResult(r, data.records) && (
                  <p>
                    Change since{" "}
                    {previousResult(r, data.records)!.fields.period}:{" "}
                    {Number(r.fields.actual) -
                      Number(
                        previousResult(r, data.records)!.fields.actual,
                      )}{" "}
                    {r.fields.unit}. Compare the recorded measurement sources
                    when interpreting this change.
                  </p>
                )}
                <p>Attribution: {r.fields.attribution || "Not specified"}</p>
                {r.fields.campaign && (
                  <button
                    onClick={() =>
                      open(data.records.find((a) => a.id === r.fields.campaign))
                    }
                  >
                    Open activity
                  </button>
                )}
              </>
            ) : (
              <>
                <p>
                  {r.fields.activityKind || "Campaign"} · {r.fields.objective}
                </p>
                <p>
                  Audience: {r.fields.audience || "Not recorded"} · Offer:{" "}
                  {r.fields.offer || "Not recorded"}
                </p>
                <p>
                  Success measure: {r.fields.successMeasure || "Not recorded"}
                </p>
                <button
                  onClick={() =>
                    open(undefined, {
                      module: "Analytics & Insights",
                      fields: { campaign: r.id },
                    })
                  }
                >
                  Record activity result
                </button>
                <details>
                  <summary>Supporting materials & results</summary>
                  {records
                    .filter((a) => a.fields.campaign === r.id)
                    .map((a) => (
                      <p key={a.id}>
                        <button onClick={() => open(a)}>
                          {a.title} · {a.module}
                        </button>
                      </p>
                    ))}
                </details>
              </>
            )}
            <button onClick={() => open(r)}>Open record</button>
          </article>
        ))}
      </section>
    </>
  );
}
