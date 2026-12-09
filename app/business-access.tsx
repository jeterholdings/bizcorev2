"use client";
import { useState, type FormEvent } from "react";
import { roles, centers, roleCenter } from "@/lib/config";
import type { Workspace } from "@/lib/types";
export function BusinessAccess({
  data,
  save,
  busy,
}: {
  data: Workspace;
  save: (action: string, body: unknown, message?: string) => Promise<unknown>;
  busy: boolean;
}) {
  const [email, setEmail] = useState(""),
    [role, setRole] = useState("TEAM_MEMBER"),
    [center, setCenter] = useState("Operations"),
    [extra, setExtra] = useState<string[]>([]),
    [editing, setEditing] = useState("");
  if (!data.isBusinessOwner) return null;
  const reset = () => {
    setEditing("");
    setEmail("");
    setRole("TEAM_MEMBER");
    setCenter("Operations");
    setExtra([]);
  };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const result = await save(
      "memberships",
      {
        ...(editing ? { userId: editing } : { email }),
        role,
        center: roleCenter[role] ?? center,
        centerAccess: extra,
        active: true,
      },
      "Business access saved",
    );
    if (result) reset();
  }
  return (
    <section className="panel padded business-access">
      <h2>Business access & team roles</h2>
      <p>
        Manage access to{" "}
        <b>
          {data.businesses.find((b) => b.id === data.activeBusinessId)?.name}
        </b>
        . Roles and center access apply only to this business.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Team member</th>
              <th>Role / center</th>
              <th>Access</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.memberships.map((m) => {
              const user = data.users.find((p) => p.id === m.userId);
              return (
                <tr key={m.id}>
                  <td>
                    {user?.name ?? "Team account"}
                    <small>{user?.email}</small>
                  </td>
                  <td>
                    {m.role.toLowerCase().replaceAll("_", " ")}
                    <small>
                      {m.center}
                      {m.centerAccess.length
                        ? ` + ${m.centerAccess.join(", ")}`
                        : ""}
                    </small>
                  </td>
                  <td>{m.active ? "Granted" : "Revoked"}</td>
                  <td>
                    <div className="row">
                      <button
                        disabled={busy}
                        onClick={() => {
                          setEditing(m.userId);
                          setEmail(user?.email ?? "");
                          setRole(m.role);
                          setCenter(m.center);
                          setExtra(m.centerAccess);
                        }}
                      >
                        Edit access
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          save(
                            "memberships",
                            {
                              userId: m.userId,
                              role: m.role,
                              center: m.center,
                              centerAccess: m.centerAccess,
                              active: !m.active,
                            },
                            m.active
                              ? "Access revoked for this business"
                              : "Business access restored",
                          )
                        }
                      >
                        {m.active ? "Revoke" : "Restore"}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <form onSubmit={submit}>
        <h3>
          {editing
            ? "Update this business membership"
            : "Add an existing account to this business"}
        </h3>
        <div className="form-grid">
          <label className="field">
            <span>Team member email</span>
            <input
              type="email"
              required
              disabled={!!editing}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Business role</span>
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              {roles.map((r) => (
                <option value={r} key={r}>
                  {r.toLowerCase().replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Home center in this business</span>
            <select
              disabled={!!roleCenter[role]}
              value={roleCenter[role] ?? center}
              onChange={(e) => setCenter(e.target.value)}
            >
              {centers.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        <fieldset className="access-grants">
          <legend>Additional centers in this business</legend>
          {centers
            .filter((c) => c !== (roleCenter[role] ?? center))
            .map((c) => (
              <label key={c}>
                <input
                  type="checkbox"
                  checked={extra.includes(c)}
                  onChange={(e) =>
                    setExtra((v) =>
                      e.target.checked ? [...v, c] : v.filter((x) => x !== c),
                    )
                  }
                />
                {c}
              </label>
            ))}
        </fieldset>
        <div className="row">
          <button className="primary" disabled={busy}>
            {editing ? "Save business role" : "Grant business access"}
          </button>
          {editing && (
            <button type="button" onClick={reset}>
              Cancel edit
            </button>
          )}
        </div>
        <p className="form-help">
          For a new person, use Add team member first. A person can have a
          different role in each business. Revoking one membership preserves
          their other business access and historical records.
        </p>
      </form>
    </section>
  );
}
