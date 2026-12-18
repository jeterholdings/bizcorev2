export const capabilities = [
  "tax.read",
  "tax.assign",
  "tax.fees.write",
  "tax.documents.read",
  "tax.documents.write",
  "tax.signatures.request",
  "communications.manage",
  "tax.compliance.request",
  "tax.transmit",
  "tax.finance.confirm",
  "tax.team.manage",
  "communications.company.read",
] as const;
export type Capability = (typeof capabilities)[number];
export const commandContracts = {
 "return.progress": { capability: "tax.compliance.request", supported: true },
  "portal.action": { capability: "tax.read", supported: true },
  "return.assign": { capability: "tax.assign", supported: true },
  "return.fees": { capability: "tax.fees.write", supported: true },
  "document.prepare": { capability: "tax.documents.write", supported: true },
  "document.finalize": { capability: "tax.documents.write", supported: true },
  "document.review": { capability: "tax.documents.write", supported: true },
  "return.compliance": {
    capability: "tax.compliance.request",
    supported: true,
  },
  "return.signature": { capability: "tax.signatures.request", supported: true },
  "return.transmit": { capability: "tax.transmit", supported: true },
  "team.invite": { capability: "tax.team.manage", supported: true },
  "team.access": { capability: "tax.team.manage", supported: true },
  "team.assign": { capability: "tax.team.manage", supported: true },
  "notification.retry": {
    capability: "communications.manage",
    supported: true,
  },
  "notification.cancel": {
    capability: "communications.manage",
    supported: true,
  },
  "communication.pause": {
    capability: "communications.manage",
    supported: true,
  },
  "notification.pause": {
    capability: "communications.manage",
    supported: true,
  },
  "refund.deposit": { capability: "tax.finance.confirm", supported: true },
  "refund.reconciliation": {
    capability: "tax.finance.confirm",
    supported: true,
  },
  "commission.paid": { capability: "tax.finance.confirm", supported: true },
  "referral.paid": { capability: "tax.finance.confirm", supported: true },
} as const;
export const dashboardWidgets = [
  "delivery",
  "capacity",
  "tax-queue",
  "finance",
  "communication",
] as const;
export const canonicalTaxStatuses = [
  "NEW_INTAKE",
  "IN_PREP",
  "REVIEW",
  "TRANSMITTED",
  "IRS_ACCEPTED",
  "IRS_REJECTED",
  "NOT_PROCEEDING",
  "NOT_FILED_BY_ATD",
] as const;
