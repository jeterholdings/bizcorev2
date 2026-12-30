"use client";
import { useState } from "react";
import type { Workspace } from "@/lib/types";
import { centers, type CenterPermission } from "@/lib/config";
import {
  optionalCapabilities,
  workspaceConfig,
  capabilityRecommendations,
  moduleEnabled,
} from "@/lib/workspace-capabilities";
import type { OpenRecord, Save } from "./marketing-workspace";
export function WorkspaceConfiguration({
  data,
  save,
  busy,
  open,
}: {
  data: Workspace;
  save: Save;
  busy: boolean;
  open: OpenRecord;
}) {
  const business = data.businesses.find((b) => b.id === data.activeBusinessId)!;
  const [config, setConfig] = useState(() =>
    workspaceConfig(business.workspaceConfig),
  );
  const [reason, setReason] = useState("");
  const [member, setMember] = useState("");
  const [center, setCenter] = useState("Operations");
  const rule = config.permissions?.[member]?.[center] ?? {};
  const updateRule = (update: Partial<CenterPermission>) =>
    setConfig((c) => ({
      ...c,
      permissions: {
        ...c.permissions,
        [member]: {
          ...c.permissions?.[member],
          [center]: { ...rule, ...update },
        },
      },
    }));
  const recommendations = capabilityRecommendations(config.profile);
  return (
    <section className="panel function-panel">
      <h2>Workspace capabilities & permissions</h2>
      {data.isBusinessOwner && (
        <>
          <p>
            Profile changes produce recommendations. Review the choices below
            and save to apply them. Permission restrictions narrow existing role
            access; they do not grant a new role or center.
          </p>
          <div className="row">
            <label>
              Team size{" "}
              <select
                aria-label="Team size"
                value={config.profile?.teamSize ?? "Unspecified"}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    profile: {
                      operatingModel:
                        c.profile?.operatingModel ?? "Unspecified",
                      teamSize: e.target.value,
                    },
                  }))
                }
              >
                {["Solo", "2–10", "11–50", "51+", "Unspecified"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Operating model{" "}
              <select
                aria-label="Operating model"
                value={config.profile?.operatingModel ?? "Unspecified"}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    profile: {
                      teamSize: c.profile?.teamSize ?? "Unspecified",
                      operatingModel: e.target.value,
                    },
                  }))
                }
              >
                {["Online", "In person", "Hybrid", "Unspecified"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          {Object.entries(optionalCapabilities).map(([key, item]) => (
            <label className="checkbox-row" key={key}>
              <input
                type="checkbox"
                checked={!config.disabled?.includes(key)}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    disabled: e.target.checked
                      ? (c.disabled ?? []).filter((k) => k !== key)
                      : [...new Set([...(c.disabled ?? []), key])],
                  }))
                }
              />
              {item.label} ·{" "}
              {recommendations[key as keyof typeof recommendations]
                ? "Recommended for this profile"
                : "Optional; enable when relevant"}
            </label>
          ))}
          <p>
            Disabling stops new activity and removes daily navigation.
            Outstanding records must be resolved or deleted first. Historical
            access remains below, and capabilities can be re-enabled.
          </p>
          <details>
            <summary>Member action permissions & record scope</summary>
            <div className="row">
              <label>
                Member{" "}
                <select
                  value={member}
                  onChange={(e) => setMember(e.target.value)}
                >
                  <option value="">Select member</option>
                  {data.users
                    .filter((u) => u.active && u.id !== business.ownerId)
                    .map((u) => (
                      <option value={u.id} key={u.id}>
                        {u.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Center{" "}
                <select
                  value={center}
                  onChange={(e) => setCenter(e.target.value)}
                >
                  {centers.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>
            {member && (
              <>
                {(
                  ["view", "create", "edit", "approve", "administer"] as const
                ).map((action) => (
                  <label key={action} className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={rule[action] !== false}
                      onChange={(e) =>
                        updateRule({ [action]: e.target.checked })
                      }
                    />
                    {action} within role access
                  </label>
                ))}
                <label>
                  Direct reports in this business
                  <select
                    multiple
                    value={config.teams?.[member] ?? []}
                    onChange={(e) => {
                      const ids = Array.from(
                        e.target.selectedOptions,
                        (option) => option.value,
                      );
                      setConfig((c) => ({
                        ...c,
                        teams: { ...c.teams, [member]: ids },
                      }));
                    }}
                  >
                    {data.users
                      .filter(
                        (u) =>
                          u.active &&
                          u.id !== member &&
                          u.id !== business.ownerId,
                      )
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Record scope{" "}
                  <select
                    value={rule.scope ?? "business"}
                    onChange={(e) =>
                      updateRule({
                        scope: e.target.value as CenterPermission["scope"],
                      })
                    }
                  >
                    {["own", "assigned", "team", "business"].map((scope) => (
                      <option key={scope}>{scope}</option>
                    ))}
                  </select>
                </label>
                <p>
                  Business uses existing role scope. Team includes this person
                  and their direct reports. Existing business and source
                  permissions still apply.
                </p>
              </>
            )}
          </details>
          <label>
            Reason for access restrictions
            <textarea
              value={reason}
              maxLength={2000}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <button
            disabled={busy}
            onClick={() =>
              save(
                "workspace-policy",
                { version: business.workspaceVersion ?? 1, config, reason },
                "Workspace configuration saved",
              )
            }
          >
            Save workspace configuration
          </button>
        </>
      )}
      {data.isBusinessOwner && (
        <details open>
          <summary>Restriction review</summary>
          <p>
            Shared task history is visible across the business, including work
            created before a teammate joined. Personal My work lists still show
            assigned tasks.
          </p>
          <p>
            Only the business owner can save access restrictions or add task
            dependencies. New restrictions require a reason recorded in the
            audit history.
          </p>
          <p>
            Last recorded reason:{" "}
            {workspaceConfig(business.workspaceConfig).restrictionReason ||
              "No reason recorded for existing restrictions"}
          </p>
          <h3>Configured restrictions</h3>
          <ul>
            {(config.disabled ?? []).map((key) => (
              <li key={key}>Disabled capability: {key}</li>
            ))}
            {Object.entries(config.permissions ?? {}).flatMap(([id, rules]) =>
              Object.entries(rules).flatMap(([area, rule]) =>
                Object.entries(rule)
                  .filter(
                    ([key, value]) =>
                      value === false ||
                      (key === "scope" && value !== "business"),
                  )
                  .map(([key, value]) => (
                    <li key={`${id}-${area}-${key}`}>
                      {data.users.find((user) => user.id === id)?.name ?? id} ·{" "}
                      {area} · {key}: {String(value)}
                    </li>
                  )),
              ),
            )}
          </ul>
          <h3>Task dependencies</h3>
          {data.tasks
            .filter((task) => task.dependencyIds?.length)
            .map((task) => (
              <div key={task.id}>
                <p>
                  {task.title}: waiting on{" "}
                  {task
                    .dependencyIds!.map(
                      (id) =>
                        data.tasks.find((candidate) => candidate.id === id)
                          ?.title ?? id,
                    )
                    .join(", ")}
                </p>
                <button
                  disabled={busy}
                  onClick={() =>
                    save(
                      "task-summary",
                      {
                        id: task.id,
                        version: task.version,
                        patch: { dependencyIds: [] },
                      },
                      "Dependencies removed",
                    )
                  }
                >
                  Remove dependencies from {task.title}
                </button>
              </div>
            ))}
          <p>
            Business membership, client-source authorization, validation,
            conflict checks and audit history protect data and are retained. The
            full review is documented in the repository.
          </p>
        </details>
      )}
      <details>
        <summary>Deleted capabilities</summary>
        <p>
          Historical records from disabled functions retain their original
          permissions.
        </p>
        {data.records
          .filter((r) => !moduleEnabled(business.workspaceConfig, r.module))
          .map((r) => (
            <p key={r.id}>
              <button onClick={() => open(r)}>
                {r.title} · {r.module} · {r.status}
              </button>
            </p>
          ))}
      </details>
    </section>
  );
}
