/** Synthetic fixtures only. Refuses databases whose name does not include test. */
import { Pool } from "pg";
import { createHash } from "node:crypto";
const url = process.env.ATD_TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes("test"))
  throw new Error("Use an isolated ATD test database");
const db = new Pool({ connectionString: url });
const tenant = "bizcore-e2e-tenant",
  business = "11111111-1111-4111-8111-111111111111";
try {
  await db.query(
    `INSERT INTO "Tenant" (id,name,slug,"updatedAt") VALUES ($1,'ATD Integration Test','bizcore-e2e',NOW()) ON CONFLICT DO NOTHING`,
    [tenant],
  );
  for (const [id, name, role] of [
    ["ceo", "Avery Test CEO", "CEO"],
    ["client", "Morgan Demo Client", "CLIENT"],
    ["other-client", "Unrelated Client", "CLIENT"],
    ["admin", "Jordan Test Admin", "ADMIN"],
  ]) {
    await db.query(
      `INSERT INTO "User" (id,name,email,"updatedAt") VALUES ($1,$2,$3,NOW()) ON CONFLICT DO NOTHING`,
      [`test-user-${id}`, name, `${id}@example.test`],
    );
    await db.query(
      `INSERT INTO "Membership" (id,"tenantId","userId",role,"updatedAt") VALUES ($1,$2,$3,$4,NOW()) ON CONFLICT DO NOTHING`,
      [`test-member-${id}`, tenant, `test-user-${id}`, role],
    );
  }
  await db.query(
    `INSERT INTO "TaxIntake" (id,"tenantId","clientMembershipId","encryptedPayload","firstName","lastName",email,status,"updatedAt") VALUES ('test-intake',$1,'test-member-client','not-read-in-this-reference-fixture','Morgan','Demo','morgan@example.test','SUBMITTED',NOW()) ON CONFLICT DO NOTHING`,
    [tenant],
  );
  for (const [id, year, status, mode] of [
    ["test-return-2026", "2026", "IN_PREP", null],
    ["test-return-2025", "2025", "IRS_ACCEPTED", null],
    ["test-return-historical", "2024", "NEW_INTAKE", "DOCUMENTS_ONLY"],
  ])
    await db.query(
      `INSERT INTO "TaxReturnProfile" (id,"tenantId","intakeId","taxYear",status,"migrationTrackingMode","updatedAt") VALUES ($1,$2,'test-intake',$3,$4,$5,NOW()) ON CONFLICT DO NOTHING`,
      [id, tenant, year, status, mode],
    );
  await db.query(
    `INSERT INTO "ReturnFee" (id,"tenantId","returnProfileId","prepareFeeCents","confirmedAt","updatedAt") VALUES ('test-fee',$1,'test-return-2025',25000,NOW(),NOW()) ON CONFLICT DO NOTHING`,
    [tenant],
  );
  for (const [id, status, attempts] of [
    ["test-notice-pending", "PENDING", 0],
    ["test-notice-sent", "SENT", 1],
  ])
    await db.query(
      `INSERT INTO "Notification" (id,"tenantId","recipientMembershipId","eventType","deduplicationKey",title,detail,href,"emailStatus","emailAttempts","updatedAt") VALUES ($1,$2,'test-member-ceo','INTAKE_SUBMITTED',$1,'Tax intake received · demonstration','Synthetic test notification','/', $3,$4,NOW()) ON CONFLICT DO NOTHING`,
      [id, tenant, status, attempts],
    );
  const scopes = [
    "tax.read",
    "tax.finance.confirm",
    "tax.assign",
    "tax.fees.write",
    "tax.documents.read",
    "tax.documents.write",
    "tax.compliance.request",
    "tax.signatures.request",
    "tax.transmit",
    "tax.team.manage",
    "communications.company.read",
    "communications.manage",
  ];
  for (const [token, actor, mapping, chosen] of [
    [
      "E".repeat(43),
      "test-member-ceo",
      "22222222-2222-4222-8222-222222222222",
      scopes,
    ],
    [
      "R".repeat(43),
      "test-member-admin",
      "33333333-3333-4333-8333-333333333333",
      ["tax.read"],
    ],
  ] as const) {
    await db.query(
      `INSERT INTO "Verification" (id,identifier,value,"expiresAt") VALUES ($1,$2,$3,NOW()+INTERVAL '1 day') ON CONFLICT (id) DO UPDATE SET value=EXCLUDED.value,"expiresAt"=EXCLUDED."expiresAt"`,
      [
        `bizcore:${createHash("sha256").update(token).digest("hex")}`,
        `bizcore-grants:${tenant}`,
        JSON.stringify({
          tenantId: tenant,
          membershipId: "test-member-ceo",
          businessId: business,
          name: "Connected test only",
          actorMembershipId: actor,
          actorMappingId: mapping,
          scopes: chosen,
          finance: (chosen as readonly string[]).includes(
            "tax.finance.confirm",
          ),
        }),
      ],
    );
  }
  await db.query(
    `INSERT INTO "Tenant" (id,name,slug,"updatedAt") VALUES ('other-e2e-tenant','Other isolated tenant','other-e2e',NOW()) ON CONFLICT DO NOTHING`,
  );
  await db.query(
    `INSERT INTO "Membership" (id,"tenantId","userId",role,"updatedAt") VALUES ('other-tenant-client','other-e2e-tenant','test-user-other-client','CLIENT',NOW()) ON CONFLICT DO NOTHING`,
  );
  await db.query(
    `INSERT INTO "TaxIntake" (id,"tenantId","clientMembershipId","encryptedPayload","updatedAt") VALUES ('other-tenant-intake','other-e2e-tenant','other-tenant-client','not-read',NOW()) ON CONFLICT DO NOTHING`,
  );
  await db.query(
    `INSERT INTO "TaxReturnProfile" (id,"tenantId","intakeId","taxYear","updatedAt") VALUES ('other-tenant-return','other-e2e-tenant','other-tenant-intake','2026',NOW()) ON CONFLICT DO NOTHING`,
  );
  console.log("Synthetic ATD fixtures ready");
} finally {
  await db.end();
}
