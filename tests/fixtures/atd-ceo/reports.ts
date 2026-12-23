import fs from "node:fs";
export const dashboard = JSON.parse(
  fs.readFileSync(new URL("./dashboard.json", import.meta.url), "utf8"),
);
export const identity = {
  tenantId: dashboard.tenantId,
  businessId: dashboard.businessId,
  actorMappingId: dashboard.actorMappingId,
  membershipId: dashboard.actor.membershipId,
};
export function reportFixture(kind: string) {
  return {
    ...structuredClone(dashboard),
    resource: `ceo-${kind}`,
    privateMetadata: "must not leave server",
    stats: {
      year: 2026,
      availableYears: [2026, 2025],
      doctors: [
        {
          id: "doctor",
          name: "Example Doctor",
          email: "doctor@example.test",
          status: "ACTIVE",
          assignedClients: 4,
          activeReturns: 2,
          returnsFiled: 8,
          feesCollectedCents: 123456,
          commissionsPaidCents: 1200,
          outstandingCommissionCents: 300,
          missingCommissionCount: 1,
        },
      ],
    },
    report: {
      year: 2026,
      years: [2026, 2025],
      totalCollectedCents: 123456,
      accounts: [
        {
          accountName: "Service Income",
          subaccountName: "Preparation",
          amountCents: 123456,
        },
      ],
      mappings: [
        {
          feeType: "prepareFeeCents",
          accountName: "Service Income",
          subaccountName: "Preparation",
        },
      ],
      rows: [
        {
          id: "collection",
          returnProfileId: "return",
          doctorMembershipId: "doctor",
          clientName: "Synthetic Client",
          clientMembershipId: "client",
          taxYear: "2025",
          doctorName: "Example Doctor",
          collectedAt: null,
          collectedCents: 123456,
          itemizedFeeCents: 123456,
          projectedCommissionCents: null,
          commissionPaidCents: 0,
          atdRetainedCents: null,
          fees: [
            {
              key: "prepareFeeCents",
              label: "Preparation",
              amountCents: 123456,
            },
          ],
          allocations: [{ feeType: "prepareFeeCents", amountCents: 123456 }],
          ssn: "not allowed",
        },
      ],
    },
  };
}
