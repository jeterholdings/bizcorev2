"use client";
import { useState } from "react";
import { AtdOperationsWorkbench } from "./atd-operations-workbench";
import type { Workspace, Person } from "@/lib/types";
import { serviceAccess, financeAccess, manages } from "@/lib/config";
import { TaxWorkspace } from "./tax-workspace";
import { FinanceOperations } from "./finance-operations";
import { IntegrationControls } from "./integration-controls";
import { PortalOperations } from "./portal-operations";
import { CompanyCommunications } from "./company-communications";
import { ManagementDashboard } from "./management-dashboard";
export function operationsPages(
  u: Person,
  center: string,
  owner: boolean,
  industry: string = "tax",
) {
  return [
    "Management Overview",
    ...(industry === "tax" &&
    serviceAccess(u) &&
    ["Executive", "Operations"].includes(center)
      ? ["Tax Clients"]
      : []),
    ...(industry === "tax" &&
    financeAccess(u) &&
    ["Executive", "Finance"].includes(center)
      ? ["Tax Finance"]
      : []),
    ...(industry === "tax" &&
    serviceAccess(u) &&
    manages(u) &&
    ["Executive", "Operations"].includes(center)
      ? ["Team Portals"]
      : []),
    ...(manages(u) && ["Executive", "Operations", "Marketing"].includes(center)
      ? ["Company Communications"]
      : []),
    ...(owner && center === "Executive" ? ["Integration Controls"] : []),
  ];
}
export function OperationsWorkspace({
  data,
  page,
  onSetup,
}: {
  data: Workspace;
  page: string;
  onSetup: () => void;
}) {
  const [ceoClients, setCeoClients] = useState(false);
  switch (page) {
    case "Tax Clients":
      return (
        <>
          {data.isBusinessOwner && (
            <div className="panel padded row">
              <button
                aria-pressed={ceoClients}
                onClick={() => setCeoClients(true)}
              >
                CEO client workspace
              </button>
              <button
                aria-pressed={!ceoClients}
                onClick={() => setCeoClients(false)}
              >
                Return workspace
              </button>
            </div>
          )}
          {ceoClients && data.isBusinessOwner ? (
            <AtdOperationsWorkbench
              key={data.activeBusinessId}
              businessId={data.activeBusinessId}
              initialFeature="clients"
              onSetup={onSetup}
            />
          ) : (
            <TaxWorkspace data={data} onSetup={onSetup} />
          )}
        </>
      );
    case "Tax Finance":
      return <FinanceOperations data={data} />;
    case "Team Portals":
      return <PortalOperations data={data} />;
    case "Company Communications":
      return <CompanyCommunications data={data} />;
    case "Integration Controls":
      return <IntegrationControls data={data} />;
    case "Management Overview":
      return <ManagementDashboard data={data} />;
    default:
      return null;
  }
}
