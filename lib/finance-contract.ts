import { HttpError } from "./errors";
export const object = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw new HttpError(400, "Expected an object");
  return v as Record<string, unknown>;
};
export function text(v: unknown, label: string, max = 200) {
  if (typeof v !== "string" || !v.trim() || v.length > max)
    throw new HttpError(
      400,
      `${label} is required (maximum ${max} characters)`,
    );
  return v.trim();
}
export function amount(v: unknown) {
  if (!Number.isSafeInteger(v) || Number(v) < 0 || Number(v) > 100_000_000)
    throw new HttpError(
      400,
      "Use a nonnegative integer amount in cents, up to 100,000,000",
    );
  return Number(v);
}
function day(v: unknown) {
  const s = text(v, "Actual date", 10);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    !Number.isFinite(+new Date(s)) ||
    new Date(s).toISOString().slice(0, 10) !== s ||
    s > new Date().toISOString().slice(0, 10)
  )
    throw new HttpError(400, "Enter an actual date today or earlier");
  return s;
}
export function financeCommand(type: string, input: unknown) {
  const b = object(input);
  if (type === "refund.deposit") {
    const d = object(b.deposit);
    if (
      !["FEDERAL", "STATE"].includes(String(d.jurisdiction)) ||
      d.accuracyConfirmed !== true
    )
      throw new HttpError(
        400,
        "Select a jurisdiction and confirm the deposit is accurate",
      );
    const gross = amount(d.grossAmountCents),
      client = amount(d.clientAmountCents);
    if (client > gross)
      throw new HttpError(400, "Client amount cannot exceed the full deposit");
    return {
      type,
      returnId: text(b.returnId, "Return", 100),
      deposit: {
        jurisdiction: d.jurisdiction as string,
        depositDate: day(d.depositDate),
        grossAmountCents: gross,
        clientAmountCents: client,
        traceNumber: text(d.traceNumber, "Trace number", 200),
        description: text(d.description, "Description", 2000),
        investigation:
          typeof d.investigation === "string"
            ? d.investigation.slice(0, 4000)
            : "",
        accuracyConfirmed: true,
      },
    };
  }
  if (type === "refund.reconciliation")
    return {
      type,
      returnId: text(b.returnId, "Return", 100),
      actualAmountCents: amount(b.actualAmountCents),
      date: day(b.date),
      bankReference: text(b.bankReference, "Bank reference", 300),
      resolution:
        typeof b.resolution === "string" ? b.resolution.slice(0, 2000) : "",
    };
  if (type === "commission.paid")
    return {
      type,
      payoutId: text(b.payoutId, "Payout", 100),
      paymentReference: text(b.paymentReference, "Payment reference", 300),
    };
  if (type === "referral.paid") {
    const p = object(b.payment);
    return {
      type,
      payment: {
        entryId: text(p.entryId, "Referral entry", 100),
        reference: text(p.reference, "Payment reference", 300),
        evidence: text(p.evidence, "Payment evidence", 5000),
        ...(p.paidAt ? { paidAt: `${day(p.paidAt)}T00:00:00.000Z` } : {}),
      },
    };
  }
  throw new HttpError(501, "The source bridge does not support this operation");
}
const feeKeys = [
  "prepareFeeCents",
  "eFileFeeCents",
  "profitLossFeeCents",
  "auditSupportFeeCents",
  "processingFeeCents",
  "bankFeeCents",
  "paymentProcessingFeeCents",
  "otherFeeCents",
  "documentManagementFeeCents",
  "serviceBureauFeeCents",
];
export function parseFinancePage(input: unknown) {
  const root = object(input);
  if (!Array.isArray(root.returns) || root.returns.length > 100)
    throw new HttpError(502, "Unsupported finance page");
  const rows = root.returns.map((value) => {
    const r = object(value),
      invoice = object(r.invoice),
      fee = object(invoice.items);
    if (typeof fee.paymentProcessingPaidByDoctor !== "boolean")
      throw new HttpError(502, "Missing payment-processing allocation");
    const items = feeKeys.map((key) => ({
      label: key.replace(/Cents$/, "").replace(/([a-z])([A-Z])/g, "$1 $2"),
      amountCents:
        key === "paymentProcessingFeeCents" && fee.paymentProcessingPaidByDoctor
          ? 0
          : amount(fee[key]),
      allocation: "Other",
    }));
    const total = amount(invoice.totalCents);
    if (items.reduce((sum, i) => sum + i.amountCents, 0) !== total)
      throw new HttpError(
        502,
        "Source itemized fees do not match its invoice total",
      );
    const commission = r.commission ? object(r.commission) : null;
    const payoutItems = commission ? commission.payoutItems : [];
    if (
      !Array.isArray(payoutItems) ||
      payoutItems.length > 100 ||
      !Array.isArray(r.referrals) ||
      r.referrals.length > 100
    )
      throw new HttpError(502, "Unsupported payment items");
    return {
      returnId: text(r.returnId, "Return", 100),
      clientId: r.clientId === null ? null : text(r.clientId, "Client", 100),
      taxYear: text(String(r.taxYear), "Tax year", 4),
      acceptedAt:
        r.acceptedAt === null ? null : text(r.acceptedAt, "Accepted date", 80),
      items,
      totalCents: total,
      commission: commission
        ? {
            taxDoctorMembershipId: text(
              commission.taxDoctorMembershipId,
              "Doctor",
              100,
            ),
            commissionCents: amount(commission.commissionCents),
            netCommissionCents: amount(commission.netCommissionCents),
            status: text(
              commission.status ?? "PENDING",
              "Commission status",
              80,
            ),
            payoutItems: payoutItems.map((v) => {
              const p = object(v);
              return {
                payoutId: text(p.payoutId, "Payout", 100),
                amountCents: amount(p.amountCents),
              };
            }),
          }
        : null,
      referrals: r.referrals.map((v) => {
        const p = object(v);
        return {
          id: text(p.id, "Referral", 100),
          amountCents: amount(p.amountCents),
          paidAt: p.payment
            ? text(object(p.payment).paidAt, "Paid date", 80)
            : null,
        };
      }),
    };
  });
  return {
    rows,
    nextCursor:
      root.nextCursor === null ? null : text(root.nextCursor, "Cursor", 100),
  };
}
