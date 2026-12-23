"use client";
import { useState } from "react";
import type { CeoWorkspaceView } from "@/lib/atd-workspace";
import { nativeAtdDestination } from "@/lib/atd-native-navigation";
import { useCeoRead } from "./atd-ceo-read";
import { useCeoAction } from "./atd-ceo-action";
import {
  row,
  rows,
  str,
  number,
  DataTable,
  Pager,
} from "./atd-workbench-shared";
import {
  InvitationSection,
  ResourceSection,
  TrainingSection,
} from "./atd-workbench-content";
import {
  PeopleSection,
  PreferenceSection,
  AppointmentSection,
} from "./atd-workbench-people";
import {
  NotificationSection,
  AuditSection,
  CareSection,
  ClientRequestsSection,
  MessagesSection,
  ConnectSection,
} from "./atd-workbench-communications";
import { MigrationSection } from "./atd-workbench-migration";
const features = {
  invitations: ["Client invitations", "ceo-client-invitations"],
  resources: ["Staff resources", "ceo-resources"],
  training: ["Training portal", "ceo-training"],
  connect: ["Tax Doctor Connect", "ceo-connect"],
  preferences: ["ATD email preferences", "ceo-preferences"],
  notifications: ["ATD notifications", "ceo-notifications"],
  care: ["ATD Care requests", "ceo-requests"],
  "client-requests": ["Client requests", "ceo-client-requests"],
  clients: ["Clients", "ceo-clients"],
  team: ["Staff roster and profiles", "ceo-team"],
  appointments: ["Client appointments", "ceo-appointments"],
  messages: ["ATD Messages", "ceo-inbox"],
  audit: ["Audit Logs", "ceo-audit"],
  migration: ["Migration", "ceo-migration"],
  mappings: ["Income account mappings", "ceo-financial-report"],
} as const;
export type WorkbenchFeature = keyof typeof features;
function Mappings({
  view,
  action,
}: {
  view: CeoWorkspaceView;
  action: ReturnType<typeof useCeoAction>;
}) {
  const data = row(row(view.data).report),
    [mappings, setMappings] = useState(rows(data.mappings)),
    [error, setError] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        try {
          await action.send("ceo.mappings.save", view.identity.tenantId, {
            mappings,
          });
        } catch (e) {
          setError((e as Error).message);
        }
      }}
    >
      <h3>Income account mappings</h3>
      <DataTable
        items={mappings}
        columns={[
          { label: "Fee type", cell: (r) => str(r.feeType) },
          {
            label: "Account",
            cell: (r) => (
              <input
                aria-label={`Account for ${str(r.feeType)}`}
                value={str(r.accountName)}
                maxLength={100}
                required
                disabled={
                  !view.operations.includes("ceo.mappings.save") ||
                  action.blocked
                }
                onChange={(e) =>
                  setMappings((v) =>
                    v.map((m) =>
                      m.feeType === r.feeType
                        ? { ...m, accountName: e.target.value }
                        : m,
                    ),
                  )
                }
              />
            ),
          },
          {
            label: "Subaccount",
            cell: (r) => (
              <input
                aria-label={`Subaccount for ${str(r.feeType)}`}
                value={str(r.subaccountName)}
                maxLength={100}
                disabled={
                  !view.operations.includes("ceo.mappings.save") ||
                  action.blocked
                }
                onChange={(e) =>
                  setMappings((v) =>
                    v.map((m) =>
                      m.feeType === r.feeType
                        ? { ...m, subaccountName: e.target.value }
                        : m,
                    ),
                  )
                }
              />
            ),
          },
        ]}
      />
      {error && <p role="alert">{error}</p>}
      {view.operations.includes("ceo.mappings.save") && (
        <button disabled={action.blocked}>Save all mappings</button>
      )}
    </form>
  );
}
function RecentReceipts({ businessId }: { businessId: string }) {
  const state = useCeoRead<{ rows: ReturnType<typeof rows> }>(
      businessId,
      "ceo-receipts",
    ),
    [error, setError] = useState("");
  const reconcile = async (id: string) => {
    setError("");
    try {
      const r = await fetch("/api/operations/ceo-reconcile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-BizCore-Business": businessId,
        },
        body: JSON.stringify({ id }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || "Receipt could not be checked");
      state.refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <details className="panel padded">
      <summary>Recent ATD action receipts</summary>
      <p>
        Check interrupted or unconfirmed work before submitting another intent.
      </p>
      <button onClick={state.refresh}>Refresh receipts</button>
      {state.error && <p role="alert">{state.error}</p>}
      {error && <p role="alert">{error}</p>}
      <DataTable
        items={state.data?.rows ?? []}
        columns={[
          { label: "Action", cell: (r) => str(r.type) },
          { label: "Outcome", cell: (r) => str(r.status) },
          { label: "Details", cell: (r) => str(r.error) },
          {
            label: "Verify",
            cell: (r) => (
              <button onClick={() => void reconcile(str(r.id))}>
                Check source outcome
              </button>
            ),
          },
        ]}
      />
    </details>
  );
}
function WorkbenchFeatureView({
  businessId,
  feature,
  target,
  q,
  page,
  status,
  choose,
  onFeature,
  onSetup,
  onNavigate,
  onPage,
}: {
  businessId: string;
  feature: WorkbenchFeature;
  target: string;
  q: string;
  page: number;
  status: string;
  choose: (id: string) => void;
  onFeature: (feature: WorkbenchFeature, target?: string) => void;
  onSetup: () => void;
  onNavigate?: (page: string) => void;
  onPage: (p: number) => void;
}) {
  const [before, setBefore] = useState("");
  let resource: string = features[feature][1];
  if (target)
    resource =
      (
        {
          clients: "ceo-client",
          team: "ceo-member",
          resources: "ceo-resource",
          training: "ceo-lesson",
          care: "ceo-request",
        } as Record<string, string>
      )[feature] ?? resource;
  const state = useCeoRead<CeoWorkspaceView>(
    businessId,
    `ceo-workspace?resource=${resource}${target ? `&id=${encodeURIComponent(target)}` : ""}&q=${encodeURIComponent(q)}&page=${page}${before ? `&before=${encodeURIComponent(before)}` : ""}${feature === "migration" ? `&status=${encodeURIComponent(status)}` : ""}`,
  );
  const action = useCeoAction(businessId, state.data, state.refresh),
    view = state.data,
    data = row(view?.data);
  const open = (href: string) => {
    const destination = nativeAtdDestination(href, view?.sourceOrigin);
    if (destination && Object.hasOwn(features, destination.feature))
      onFeature(destination.feature as WorkbenchFeature, destination.target);
  };
  const props = view ? { view, action, target, choose } : null;
  const count =
      feature === "audit" ? number(row(data.audit).total) : number(data.total),
    resolvedPage =
      feature === "audit"
        ? number(row(data.audit).page)
        : number(data.page) || page;
  return (
    <section
      className="atd-ceo"
      aria-label={features[feature][0]}
      aria-busy={state.loading}
    >
      <header className="panel padded row between">
        <h2>{features[feature][0]}</h2>
        <div className="row">
          {target && <button onClick={() => choose("")}>Back to list</button>}
          <button
            disabled={state.loading || action.busy}
            onClick={state.refresh}
          >
            Refresh feature
          </button>
        </div>
      </header>
      {state.loading && (
        <p role="status">Loading your authorized ATD workspace…</p>
      )}
      {state.error && (
        <section className="panel padded">
          <p role="alert">{state.error}</p>
          <button onClick={onSetup}>Open Integration Controls</button>
        </section>
      )}
      {action.error && <p role="alert">{action.error}</p>}
      {action.notice && <p role="status">{action.notice}</p>}
      {action.receipt && action.receipt.status !== "Confirmed" && (
        <button disabled={action.busy} onClick={() => void action.reconcile()}>
          Check action outcome
        </button>
      )}
      {props && (
        <section className="panel padded">
          {feature === "invitations" && <InvitationSection {...props} />}
          {feature === "resources" && <ResourceSection {...props} />}
          {feature === "training" && <TrainingSection {...props} />}
          {feature === "connect" && (
            <ConnectSection
              {...props}
              onFinance={
                onNavigate ? () => onNavigate("Tax Finance") : undefined
              }
            />
          )}
          {feature === "preferences" && <PreferenceSection {...props} />}
          {feature === "notifications" && (
            <NotificationSection {...props} onOpen={open} />
          )}
          {feature === "audit" && <AuditSection {...props} />}
          {feature === "care" && (
            <>
              {target && (
                <div className="row">
                  <button onClick={() => setBefore("")}>Latest replies</button>
                  {data.olderCursor && (
                    <button onClick={() => setBefore(str(data.olderCursor))}>
                      Older replies
                    </button>
                  )}
                </div>
              )}
              <CareSection {...props} />
            </>
          )}
          {feature === "client-requests" && (
            <ClientRequestsSection
              {...props}
              choose={(id) => onFeature("clients", id)}
            />
          )}
          {(feature === "clients" || feature === "team") && (
            <PeopleSection {...props} businessId={businessId} kind={feature} />
          )}
          {feature === "appointments" && (
            <AppointmentSection {...props} businessId={businessId} />
          )}
          {feature === "messages" && (
            <MessagesSection {...props} businessId={businessId} />
          )}
          {feature === "migration" && (
            <MigrationSection {...props} businessId={businessId} />
          )}
          {feature === "mappings" && (
            <Mappings view={props.view} action={action} />
          )}
          <Pager
            page={resolvedPage || page}
            total={count}
            pageSize={
              feature === "audit"
                ? 50
                : number(data.pageSize) || (feature === "migration" ? 25 : 30)
            }
            onPage={onPage}
          />
        </section>
      )}
    </section>
  );
}
export function AtdOperationsWorkbench({
  businessId,
  initialFeature = "clients",
  initialTarget = "",
  onSetup,
  onNavigate,
}: {
  businessId: string;
  initialFeature?: WorkbenchFeature;
  initialTarget?: string;
  onSetup: () => void;
  onNavigate?: (page: string) => void;
}) {
  const [feature, setFeature] = useState<WorkbenchFeature>(initialFeature),
    [target, setTarget] = useState(initialTarget),
    [q, setQ] = useState(""),
    [page, setPage] = useState(1),
    [status, setStatus] = useState("all");
  const select = (feature: WorkbenchFeature, target = "") => {
    setFeature(feature);
    setTarget(target);
    setQ("");
    setPage(1);
    setStatus("all");
  };
  return (
    <div className="atd-native-workbench">
      <nav className="panel padded row" aria-label="ATD operational features">
        <label>
          ATD feature{" "}
          <select
            value={feature}
            onChange={(e) => select(e.target.value as WorkbenchFeature)}
          >
            {Object.entries(features).map(([key, [label]]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {["clients", "team", "care", "audit"].includes(feature) && !target && (
          <label>
            Search {features[feature][0]}{" "}
            <input
              value={q}
              maxLength={200}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </label>
        )}
        {feature === "migration" && (
          <label>
            Migration status{" "}
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              {[
                "all",
                "in-progress",
                "imported",
                "needs-attention",
                "cancelled",
              ].map((s) => (
                <option key={s} value={s}>
                  {s.replaceAll("-", " ")}
                </option>
              ))}
            </select>
          </label>
        )}
      </nav>
      <WorkbenchFeatureView
        key={`${businessId}:${feature}:${target}`}
        businessId={businessId}
        feature={feature}
        target={target}
        q={q}
        page={page}
        status={status}
        choose={(id) => {
          setTarget(id);
          setPage(1);
        }}
        onFeature={select}
        onSetup={onSetup}
        onNavigate={onNavigate}
        onPage={setPage}
      />
      <RecentReceipts businessId={businessId} />
    </div>
  );
}
