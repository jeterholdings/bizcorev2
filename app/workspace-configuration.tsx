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
          <button
            disabled={busy}
            onClick={() =>
              save(
                "workspace-policy",
                { version: business.workspaceVersion ?? 1, config },
                "Workspace configuration saved",
              )
            }
          >
            Save workspace configuration
          </button>
        </>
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
