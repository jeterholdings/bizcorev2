"use client";
import { formatDateText } from "../lib/date-format";
import { usePageHeroActions } from "./page-hero";
import { canAction, scopeAllows } from "@/lib/config";
import { useState } from "react";
import type { Workspace } from "@/lib/types";
import type { OpenRecord } from "./marketing-workspace";
import { moduleFields } from "@/lib/config";
const groups: Record<
  string,
  { title: string; description: string; modules: string[]; tools?: string[] }
> = {
  "Pay Arrangements": {
    title: "Compensation",
    description:
      "Maintain agreed salary, hourly, and contract terms with effective dates and change reasons. Finance owns amounts due, payments, and reconciliation. Record a new arrangement for each authorized change; these terms do not calculate payroll or execute payments.",
    modules: ["Pay Arrangements"],
    tools: ["Payroll & Compensation"],
  },
  "People Directory": {
    title: "People",
    description:
      "Employees, contractors, and other working relationships. A person does not need a BizCore login. Account access is managed separately by authorized administrators.",
    modules: ["People Directory", "People Transitions", "Policies & Documents"],
    tools: ["Team"],
  },
  Infrastructure: {
    title: "Tools & systems",
    description:
      "Track the technology your business uses, its purpose, ownership, provider, renewals, and supporting information. Financial records remain in Finance.",
    modules: ["Infrastructure", "Technical Documentation"],
  },
  "System Access": {
    title: "Access & security",
    description:
      "Record external access requests, reviews, removals, and security concerns. Requested changes remain distinct from confirmed provider actions. Keep passwords in your credential manager; BizCore permissions belong in authorized administration.",
    modules: ["System Access"],
  },
  "Technology Support": {
    title: "Support & maintenance",
    description:
      "Resolve problems and interruptions, schedule upkeep, and link affected systems, shared assignments, and significant operational issues.",
    modules: ["Technology Support", "Bugs & Incidents"],
    tools: ["Tasks & Workload"],
  },
};
export function functionRecordGroup(center: string, page: string) {
  if (center === "HR" && page === "Pay Arrangements")
    return groups["Pay Arrangements"];
  const key =
    center === "HR" &&
    ["People Directory", "People Transitions", "Policies & Documents"].includes(
      page,
    )
      ? "People Directory"
      : center === "Technology"
        ? Object.keys(groups).find(
            (k) =>
              !["People Directory", "Pay Arrangements"].includes(k) &&
              groups[k].modules.includes(page),
          )
        : undefined;
  return key ? groups[key] : undefined;
}
export function FunctionRecords({
  data,
  center,
  page,
  open,
  navigate,
}: {
  data: Workspace;
  center: string;
  page: string;
  open: OpenRecord;
  navigate: (p: string) => void;
}) {
  const group = functionRecordGroup(center, page)!;
  const heroActive = usePageHeroActions({
    primary: canAction(data.user, center, "create")
      ? {
          label: "New record",
          icon: "plus",
          onClick: () => open(undefined, { module: group.modules[0] }),
        }
      : undefined,
    secondary: { label: "Archived records", onClick: () => setArchived(true) },
  });
  const [kind, setKind] = useState("");
  const [search, setSearch] = useState("");
  const [archived, setArchived] = useState(false);
  const records = data.records.filter(
    (r) =>
      r.center === center &&
      group.modules.includes(r.module) &&
      r.archived === archived &&
      (!kind || r.module === kind) &&
      `${r.title} ${r.description} ${Object.values(r.fields).join(" ")}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const accounts =
    center === "HR" && group.title === "People" && !archived && !kind
      ? data.users.filter(
          (person) =>
            person.active &&
            scopeAllows(data.user, "HR", { ownerId: person.id }) &&
            !data.records.some(
              (r) =>
                r.module === "People Directory" &&
                r.fields.userId === person.id,
            ) &&
            `${person.name} ${person.title}`
              .toLowerCase()
              .includes(search.toLowerCase()),
        )
      : [];
  return (
    <>
      <section className="panel function-panel">
        <p>{group.description}</p>
        <div className="row">
          {canAction(data.user, center, "create") &&
            !heroActive &&
            group.modules
              .filter((m) => m !== "Bugs & Incidents")
              .map((m) => (
                <button key={m} onClick={() => open(undefined, { module: m })}>
                  New{" "}
                  {m === "People Directory"
                    ? "person"
                    : m === "Infrastructure"
                      ? "tool or system"
                      : m === "Technology Support"
                        ? "support item"
                        : m === "System Access"
                          ? "access or security item"
                          : m.toLowerCase()}
                </button>
              ))}
        </div>
      </section>
      {group.tools && (
        <details className="function-tools">
          <summary>Supporting tools</summary>
          {group.tools.map((p) => (
            <button key={p} onClick={() => navigate(p)}>
              {p === "Team"
                ? "BizCore accounts & administration"
                : "Shared assignments"}
            </button>
          ))}
        </details>
      )}
      <section className="panel function-panel">
        <div className="toolbar">
          <label>
            Search{" "}
            <input value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          {group.modules.length > 1 && (
            <label>
              Type{" "}
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="">All</option>
                {group.modules.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          )}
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
        {accounts.map((person) => (
          <article className="workflow-step" key={`account-${person.id}`}>
            <h3>{person.name}</h3>
            <p>
              {person.title} · {person.center} · BizCore account
            </p>
            {canAction(data.user, "HR", "create") && (
              <button
                onClick={() =>
                  open(undefined, {
                    module: "People Directory",
                    title: person.name,
                    fields: {
                      relationship: "Employee",
                      userId: person.id,
                      email: person.email,
                      position: person.title,
                    },
                  })
                }
              >
                Create working profile
              </button>
            )}
          </article>
        ))}
        {!records.length && !accounts.length && <p>No matching records.</p>}
        {records.map((r) => (
          <article className="workflow-step" key={r.id}>
            <h3>{r.title}</h3>
            <p>{r.description}</p>
            <p>
              {r.module} · {r.status} ·{" "}
              {data.users.find((u) => u.id === r.ownerId)?.name ??
                "Owner unavailable"}
            </p>
            <dl>
              {Object.entries(r.fields)
                .filter(([k]) => !["linkedTaskIds"].includes(k))
                .map(([k, v]) => {
                  const field = moduleFields[r.module]?.find(
                    (f) => f.key === k,
                  );
                  const source = field?.linkedModule
                    ? data.records.find((a) => a.id === v)
                    : undefined;
                  return (
                    <div key={k}>
                      <dt>{field?.label ?? k}</dt>
                      <dd>
                        {source ? (
                          <button onClick={() => open(source)}>
                            {source.title}
                          </button>
                        ) : field?.type === "worker" ? (
                          (data.peopleIdentities?.find((p) => p.id === v)
                            ?.title ?? "Working profile unavailable")
                        ) : field?.type === "user" ? (
                          (data.users.find((u) => u.id === v)?.name ??
                          "Unavailable account")
                        ) : (
                          formatDateText(v)
                        )}
                      </dd>
                    </div>
                  );
                })}
            </dl>
            <button onClick={() => open(r)}>Open record</button>
          </article>
        ))}
      </section>
    </>
  );
}
