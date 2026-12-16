import { Pool } from "pg";
import { createHash } from "node:crypto";
for (const key of ["DATABASE_URL", "ATD_TEST_DATABASE_URL"])
  if (
    !process.env[key] ||
    !new URL(process.env[key]!).pathname.endsWith("team_portal_test")
  )
    throw Error("Use the isolated portal example databases");
const source = new Pool({
  connectionString: process.env.ATD_TEST_DATABASE_URL,
});
const tenant = "bizcore-e2e-tenant";
try {
  for (const [id, role] of [
    ["lead", "TAX_LEAD"],
    ["doctor", "TAX_DOCTOR"],
    ["outsider", "TAX_DOCTOR"],
    ["aide", "TAX_AIDE"],
  ]) {
    await source.query(
      `INSERT INTO "User" (id,name,email,"updatedAt") VALUES ($1,$2,$3,NOW()) ON CONFLICT DO NOTHING`,
      [`portal-user-${id}`, `Example ${id}`, `${id}@portal.example.test`],
    );
    await source.query(
      `INSERT INTO "Membership" (id,"tenantId","userId",role,"isExistingTaxDoctor","updatedAt") VALUES ($1,$2,$3,$4,true,NOW()) ON CONFLICT (id) DO UPDATE SET status='ACTIVE'`,
      [`portal-member-${id}`, tenant, `portal-user-${id}`, role],
    );
  }
  await source.query(
    `INSERT INTO "Team" (id,"tenantId",name,"leadMembershipId","updatedAt") VALUES ('portal-team',$1,'Example tax team','portal-member-lead',NOW()) ON CONFLICT DO NOTHING`,
    [tenant],
  );
  await source.query(
    `UPDATE "Membership" SET "teamId"='portal-team' WHERE id='portal-member-doctor'`,
  );
  await source.query(
    `UPDATE "TaxIntake" SET "assignedDoctorMembershipId"='portal-member-doctor',"assignedTeamId"='portal-team' WHERE id='test-intake'`,
  );
  await source.query(
    `INSERT INTO "TaxIntake" (id,"tenantId","clientMembershipId","encryptedPayload","firstName","lastName",status,"assignedDoctorMembershipId","updatedAt") VALUES ('portal-outsider-intake',$1,'test-member-other-client','synthetic','Unrelated','Client','SUBMITTED','portal-member-outsider',NOW()) ON CONFLICT DO NOTHING`,
    [tenant],
  );
  await source.query(
    `INSERT INTO "TaxReturnProfile" (id,"tenantId","intakeId","taxYear",status,"updatedAt") VALUES ('portal-outsider-return',$1,'portal-outsider-intake','2026','IN_PREP',NOW()) ON CONFLICT DO NOTHING`,
    [tenant],
  );
  await source.query(
    `INSERT INTO "StaffResource" (id,"tenantId",title,description,category,section,kind,url,published,"updatedAt") VALUES ('portal-guide',$1,'Example preparation checklist','Synthetic guide for portal verification','Checklists','guides','DOCUMENT','https://www.irs.gov/filing',true,NOW()),('portal-training',$1,'Example training','Synthetic training material','Getting Started','training','VIDEO','https://www.irs.gov/filing',true,NOW()) ON CONFLICT DO NOTHING`,
    [tenant],
  );
  for (const [id, letter] of [
    ["lead", "L"],
    ["doctor", "D"],
    ["outsider", "O"],
    ["aide", "A"],
  ]) {
    const scopes = [
      "tax.read",
      "tax.documents.read",
      "tax.documents.write",
      "tax.fees.write",
      "tax.compliance.request",
      "tax.signatures.request",
      ...(id === "lead" ? ["tax.team.manage", "tax.assign"] : []),
    ];
    await source.query(
      `INSERT INTO "Verification" (id,identifier,value,"expiresAt") VALUES ($1,$2,$3,NOW()+INTERVAL '7 days') ON CONFLICT (id) DO UPDATE SET value=EXCLUDED.value,"expiresAt"=EXCLUDED."expiresAt"`,
      [
        `bizcore:${createHash("sha256").update(letter.repeat(43)).digest("hex")}`,
        `bizcore-grants:${tenant}`,
        JSON.stringify({
          tenantId: tenant,
          membershipId: "test-member-ceo",
          businessId: "11111111-1111-4111-8111-111111111111",
          name: "Synthetic portal example",
          actorMembershipId: `portal-member-${id}`,
          actorMappingId: `${letter.charCodeAt(0).toString().repeat(8).slice(0, 8)}-4444-4444-8444-444444444444`,
          scopes,
        }),
      ],
    );
  }
  console.log(
    "Synthetic lead, practitioner, aide, unrelated practitioner and published materials ready.",
  );
} finally {
  await source.end();
}
