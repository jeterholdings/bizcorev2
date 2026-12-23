import type { User } from "@prisma/client";
import { HttpError } from "./errors";
import { ceoContext } from "./atd-ceo";
import { operationalRequest } from "./atd-operational";
import { operationalSettings } from "./operations-access";
import {
  parseCeoFinancials,
  verifyCeoIdentity,
  type CeoIdentity,
} from "./atd-ceo-contract";

export const ceoReportKinds = [
  "company-numbers",
  "financial-report",
  "doctor-stats",
] as const;
export type CeoReportKind = (typeof ceoReportKinds)[number];
const invalid = (): never => {
  throw new HttpError(
    502,
    "ATD returned an invalid CEO report. Refresh before continuing.",
  );
};
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : invalid();
const str = (v: unknown, max = 300): string =>
  typeof v === "string" && v.length <= max ? v : invalid();
const num = (v: unknown): number =>
  Number.isSafeInteger(v) ? Number(v) : invalid();
const count = (v: unknown): number => (num(v) >= 0 ? num(v) : invalid());
const nullable = <T>(v: unknown, parse: (v: unknown) => T) =>
  v === null ? null : parse(v);
const list = <T>(
  v: unknown,
  parse: (r: Record<string, unknown>) => T,
  max = 100000,
): T[] =>
  Array.isArray(v) && v.length <= max ? v.map((r) => parse(obj(r))) : invalid();
const date = (v: unknown): string =>
  Number.isFinite(Date.parse(str(v, 50))) ? str(v, 50) : invalid();
const year = (v: unknown): number =>
  num(v) >= 2000 && num(v) <= 9999 ? num(v) : invalid();
const years = (v: unknown): number[] =>
  Array.isArray(v) && v.length <= 100 ? v.map(year) : invalid();
export function parseCeoReport(
  payload: unknown,
  kind: CeoReportKind,
  expected: CeoIdentity,
) {
  const r = verifyCeoIdentity(payload, expected);
  if (r.schemaVersion !== 1 || r.resource !== `ceo-${kind}`) invalid();
  const meta = {
    generatedAt: date(r.generatedAt),
    actorName: str(obj(r.actor).name),
  };
  if (kind === "company-numbers")
    return { ...meta, kind, financials: parseCeoFinancials(r.financials) };
  if (kind === "doctor-stats") {
    const s = obj(r.stats);
    return {
      ...meta,
      kind,
      stats: {
        year: year(s.year),
        availableYears: years(s.availableYears),
        doctors: list(
          s.doctors,
          (d) => ({
            id: str(d.id),
            name: str(d.name),
            email: str(d.email),
            status: str(d.status),
            assignedClients: count(d.assignedClients),
            activeReturns: count(d.activeReturns),
            returnsFiled: count(d.returnsFiled),
            feesCollectedCents: num(d.feesCollectedCents),
            commissionsPaidCents: num(d.commissionsPaidCents),
            outstandingCommissionCents: num(d.outstandingCommissionCents),
            missingCommissionCount: count(d.missingCommissionCount),
          }),
          10000,
        ),
      },
    };
  }
  const p = obj(r.report);
  return {
    ...meta,
    kind,
    report: {
      year: year(p.year),
      years: years(p.years),
      totalCollectedCents: num(p.totalCollectedCents),
      accounts: list(p.accounts, (a) => ({
        accountName: str(a.accountName, 100),
        subaccountName: str(a.subaccountName, 100),
        amountCents: num(a.amountCents),
      })),
      mappings: list(
        p.mappings,
        (m) => ({
          feeType: str(m.feeType, 100),
          accountName: str(m.accountName, 100),
          subaccountName: str(m.subaccountName, 100),
        }),
        100,
      ),
      rows: list(p.rows, (a) => ({
        id: str(a.id),
        returnProfileId: nullable(a.returnProfileId, str),
        doctorMembershipId: nullable(a.doctorMembershipId, str),
        clientName: str(a.clientName),
        clientMembershipId: nullable(a.clientMembershipId, str),
        taxYear: str(a.taxYear, 30),
        doctorName: str(a.doctorName),
        collectedAt: nullable(a.collectedAt, date),
        collectedCents: num(a.collectedCents),
        itemizedFeeCents: num(a.itemizedFeeCents),
        projectedCommissionCents: nullable(a.projectedCommissionCents, num),
        commissionPaidCents: num(a.commissionPaidCents),
        atdRetainedCents: nullable(a.atdRetainedCents, num),
        fees: list(
          a.fees,
          (f) => ({
            key: str(f.key),
            label: str(f.label),
            amountCents: num(f.amountCents),
          }),
          100,
        ),
        allocations: list(
          a.allocations,
          (f) => ({ feeType: str(f.feeType), amountCents: num(f.amountCents) }),
          100,
        ),
      })),
    },
  };
}
export type CeoReport = ReturnType<typeof parseCeoReport>;
export async function readCeoReport(user: User, query: URLSearchParams) {
  const kind = query.get("kind");
  if (!ceoReportKinds.includes(kind as CeoReportKind))
    throw new HttpError(400, "Choose a supported CEO report");
  const selectedYear = query.get("year");
  if (selectedYear !== null && !/^\d{4}$/.test(selectedYear))
    throw new HttpError(400, "Choose a valid business year");
  const { caps, expected, revision } = await ceoContext(user);
  const resource = `ceo-${kind}`;
  if (
    !Array.isArray(caps.scopes) ||
    !caps.scopes.includes("tax.ceo.read") ||
    !Array.isArray(caps.resources) ||
    !caps.resources.includes(resource)
  )
    throw new HttpError(
      403,
      "Your ATD grant does not authorize this CEO report. Verify source access in Integration Controls.",
    );
  return parseCeoReport(
    await operationalRequest(
      user,
      resource,
      selectedYear ? { year: selectedYear } : {},
      undefined,
      revision,
    ),
    kind as CeoReportKind,
    expected,
  );
}
export async function readCeoAccess(user: User) {
  const { caps, connection } = await ceoContext(user);
  const settings = await operationalSettings();
  const scopes = Array.isArray(caps.scopes)
    ? caps.scopes.filter((v): v is string => typeof v === "string")
    : [];
  const resources = Array.isArray(caps.resources)
    ? caps.resources.filter((v): v is string => typeof v === "string")
    : [];
  return {
    role: "CEO",
    taxPreview: settings.taxPreview,
    legacyProtocol: connection.protocolVersion,
    scopes,
    features: [
      ["CEO dashboard", "tax.ceo.read", "ceo-dashboard"],
      ["Read-only role previews", "tax.ceo.preview.read", "ceo-role-preview"],
      ["Company Numbers", "tax.ceo.read", "ceo-company-numbers"],
      ["Financial Reports", "tax.ceo.read", "ceo-financial-report"],
      ["Tax Doctor Statistics", "tax.ceo.read", "ceo-doctor-stats"],
      ["Client and return workspace", "tax.ceo.clients.read", "ceo-clients"],
      ["Staff roster and team management", "tax.ceo.team.read", "ceo-team"],
      ["Staff resources", "tax.ceo.resources.read", "ceo-resources"],
      ["Training", "tax.ceo.training.read", "ceo-training"],
      [
        "Client invitations",
        "tax.ceo.invitations.read",
        "ceo-client-invitations",
      ],
      ["Tax Doctor Connect", "tax.ceo.connect.read", "ceo-connect"],
      ["ATD email preferences", "tax.ceo.preferences.read", "ceo-preferences"],
      ["ATD notifications", "tax.ceo.notifications.read", "ceo-notifications"],
      ["ATD requests", "tax.ceo.requests.read", "ceo-requests"],
      ["Audit Logs", "tax.ceo.audit", "ceo-audit"],
      ["Migration status", "tax.ceo.migration", "ceo-migration"],
      ["CEO Messages", "tax.ceo.messages.read", "ceo-inbox"],
      ["Appointment scheduling", "tax.ceo.appointments.write", ""],
    ].map(([label, scope, resource]) => ({
      label,
      scope,
      authorized: scopes.includes(scope),
      available: !resource || resources.includes(resource),
      rolloutRequired:
        label === "Client and return workspace" && !settings.taxPreview,
    })),
  };
}
export type CeoAccess = Awaited<ReturnType<typeof readCeoAccess>>;
