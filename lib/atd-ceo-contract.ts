import { HttpError } from "./errors";

type Row = Record<string, unknown>;
const invalid = (): never => {
  throw new HttpError(
    502,
    "ATD returned invalid CEO data. Refresh or open ATD.",
  );
};
const object = (v: unknown): Row =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : invalid();
const text = (v: unknown, max = 300): string =>
  typeof v === "string" && v.length <= max ? v : invalid();
const count = (v: unknown): number =>
  Number.isSafeInteger(v) && Number(v) >= 0 ? Number(v) : invalid();
const cents = (v: unknown): number =>
  Number.isSafeInteger(v) ? Number(v) : invalid();
const date = (v: unknown): string => {
  const s = text(v, 50);
  return Number.isFinite(Date.parse(s)) ? s : invalid();
};
const list = <T>(v: unknown, max: number, parse: (r: Row) => T): T[] =>
  Array.isArray(v) && v.length <= max
    ? v.map((r) => parse(object(r)))
    : invalid();
export type CeoIdentity = {
  tenantId: string;
  businessId: string;
  actorMappingId: string;
  membershipId: string;
};
export function verifyCeoIdentity(payload: unknown, expected: CeoIdentity) {
  const r = object(payload),
    actor = object(r.actor);
  if (
    r.protocolVersion !== 2 ||
    r.tenantId !== expected.tenantId ||
    r.businessId !== expected.businessId ||
    r.actorMappingId !== expected.actorMappingId ||
    actor.membershipId !== expected.membershipId ||
    actor.role !== "CEO"
  )
    throw new HttpError(
      403,
      "The ATD connection must belong to this Executive’s verified CEO membership.",
    );
  return r;
}
export const ceoFinancialCards = [
  ["earningsCents", "YTD Earnings"],
  ["commissionsPaidCents", "Tax Doctor Commissions"],
  ["atdShareCents", "ATD Share"],
  ["backendFeesCents", "Backend Fees Collected"],
  ["profitLossFeesCents", "P&L Fees Collected"],
  ["referralFeesPaidCents", "Referral Fees Paid"],
] as const;
export const ceoBackendFees = [
  ["eFileFeeCents", "E-File Fee"],
  ["stateFilingFeeCents", "State Filing Fee"],
  ["auditSupportFeeCents", "Audit Protection"],
  ["paymentProcessingFeeCents", "Payment Processing Fee"],
  ["documentManagementFeeCents", "Doc Prep Fee"],
  ["serviceBureauFeeCents", "Service Bureau Fee"],
  ["otherFeeCents", "Other Fees"],
] as const;
export function parseCeoFinancials(value: unknown) {
  const f = object(value),
    fees = object(f.fees);
  const year = count(f.year);
  const availableYears =
    Array.isArray(f.availableYears) && f.availableYears.length <= 100
      ? f.availableYears.map(count)
      : invalid();
  if (
    year < 2000 ||
    year > 9999 ||
    !availableYears.includes(year) ||
    availableYears.some((y) => y < 2000 || y > 9999)
  )
    invalid();
  const amounts = Object.fromEntries(
    ceoFinancialCards.map(([key]) => [key, cents(f[key])]),
  ) as Record<(typeof ceoFinancialCards)[number][0], number>;
  return {
    year,
    availableYears,
    ...amounts,
    allTimeCollectionsCents: cents(f.allTimeCollectionsCents),
    undatedCollections: count(f.undatedCollections),
    unitemizedCents: cents(f.unitemizedCents),
    missingSplitCount: count(f.missingSplitCount),
    incompletePayments: count(f.incompletePayments),
    fees: ceoBackendFees.map(([key, label]) => ({
      key,
      label,
      cents: cents(fees[key]),
    })),
    records: list(f.records, 20, (row) => ({
      id: text(row.id),
      kind: text(row.kind, 80),
      at: date(row.at),
      recordedBy: text(row.recordedBy),
      purpose: text(row.purpose, 2000),
      feeTypes:
        Array.isArray(row.feeTypes) && row.feeTypes.length <= 30
          ? row.feeTypes.map((v) => text(v))
          : invalid(),
      amountCents: cents(row.amountCents),
    })),
  };
}
export function parseCeoDashboard(payload: unknown, expected: CeoIdentity) {
  const r = verifyCeoIdentity(payload, expected);
  if (r.resource !== "ceo-dashboard" || r.schemaVersion !== 1) invalid();
  const financials = parseCeoFinancials(r.financials),
    w = object(r.workspace),
    totals = object(w.totals);
  const statuses = object(w.statuses);
  if (Object.keys(statuses).length > 100) invalid();
  const parsedStatuses = Object.entries(statuses).map(([status, value]) => ({
    status: text(status, 100),
    count: count(value),
  }));
  if (
    !Number.isSafeInteger(
      parsedStatuses.reduce((sum, row) => sum + row.count, 0),
    )
  )
    invalid();
  return {
    generatedAt: date(r.generatedAt),
    actorName: text(object(r.actor).name),
    financials,
    workspace: {
      totals: {
        clients: count(totals.clients),
        taxDoctors: count(totals.taxDoctors),
        taxAides: count(totals.taxAides),
      },
      statuses: parsedStatuses,
      attentionCount: count(w.attentionCount),
      workload: list(w.workload, 10000, (row) => ({
        id: text(row.id),
        name: text(row.name),
        role: text(row.role, 80),
        activeCases: count(row.activeCases),
        attentionCount: count(row.attentionCount),
      })),
      attention: list(w.attention, 5, (row) => ({
        id: text(row.id),
        clientMembershipId: text(row.clientMembershipId),
        clientName: text(row.clientName),
        taxYear: text(String(row.taxYear), 4),
        status: text(row.status, 80),
        issues:
          Array.isArray(row.issues) && row.issues.length <= 30
            ? row.issues.map((v) => text(v))
            : invalid(),
      })),
      appointments: list(w.appointments, 5, (row) => ({
        id: text(row.id),
        title: text(row.title),
        at: date(row.at),
        clientMembershipId: text(row.clientMembershipId),
        taxYear: row.taxYear == null ? "" : text(String(row.taxYear), 4),
      })),
      activity: list(w.activity, 5, (row) => ({
        id: text(row.id),
        actor: text(row.actor),
        action: text(row.action),
        createdAt: date(row.createdAt),
      })),
    },
  };
}
export type CeoDashboard = ReturnType<typeof parseCeoDashboard>;
export type CeoDashboardView = CeoDashboard & { sourceOrigin: string };
