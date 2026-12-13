import { industryKey } from "../lib/industries";
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../lib/password.ts";
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
if (process.env.APP_ENV === "production")
  throw new Error("Test accounts cannot be seeded into production");
const password = process.env.SEED_PASSWORD;
if (!password || password.length < 12)
  throw new Error("Set SEED_PASSWORD (at least 12 characters)");
const accounts = [
  [
    "executive",
    "Breona Jeter",
    "EXECUTIVE",
    "Executive",
    "Chief Executive Officer",
  ],
  [
    "operations",
    "Jay Morgan",
    "OPERATIONS_MANAGER",
    "Operations",
    "Operations Manager",
  ],
  [
    "technology",
    "Ella Carter",
    "TECHNOLOGY_LEAD",
    "Technology",
    "Technology Lead",
  ],
  [
    "marketing",
    "Nicole Williams",
    "MARKETING_LEAD",
    "Marketing",
    "Marketing Lead",
  ],
  ["hr", "Joy Bennett", "HR_MANAGER", "HR", "People & Workforce Manager"],
  ["member", "Alex Davis", "TEAM_MEMBER", "Technology", "Software Developer"],
  [
    "finance",
    "Finance Tester",
    "FINANCE_MANAGER",
    "Finance",
    "Finance & Accounting Manager",
  ],
];
for (const [login, name, role, center, title] of accounts) {
  await db.user.upsert({
    where: { email: `${login}@bizcore.local` },
    update: {},
    create: {
      email: `${login}@bizcore.local`,
      name,
      role,
      center,
      title,
      passwordHash: hashPassword(password),
      centerAccess: login === "marketing" ? ["Finance"] : [],
    },
  });
}
const executive = await db.user.findUniqueOrThrow({
  where: { email: "executive@bizcore.local" },
});
for (const [name, industry, description] of [
  [
    "America’s Tax Doctor",
    "Tax services",
    "Tax preparation and advisory services.",
  ],
  [
    "JETER Technologies",
    "Technology",
    "Business software and product development.",
  ],
  [
    "Tax Doctor University",
    "Education",
    "Professional education and training.",
  ],
  [
    "America’s Business Doctor",
    "Business services",
    "Business formation and advisory.",
  ],
  [
    "America’s Grant Doctor",
    "Grant services",
    "Grant discovery and proposal services.",
  ],
  [
    "Breona the Business Bridge",
    "Consulting",
    "Speaking, partnerships, and consulting.",
  ],
  ["Real Estate", "Real estate", "Property transactions and relationships."],
])
  await db.business.upsert({
    where: { ownerId_name: { ownerId: executive.id, name } },
    update: {},
    create: {
      name,
      industry,
      industryKey: industryKey(industry),
      description,
      ownerId: executive.id,
    },
  });
const defaultBusiness = await db.business.findUniqueOrThrow({
  where: {
    ownerId_name: { ownerId: executive.id, name: "America’s Tax Doctor" },
  },
});
const technologyBusiness = await db.business.findUniqueOrThrow({
  where: {
    ownerId_name: { ownerId: executive.id, name: "JETER Technologies" },
  },
});
for (const [login] of accounts) {
  const person = await db.user.findUniqueOrThrow({
    where: { email: `${login}@bizcore.local` },
  });
  if (person.id !== executive.id) {
    await db.user.updateMany({
      where: { id: person.id, managerId: null },
      data: { managerId: executive.id },
    });
    for (const businessId of [
      defaultBusiness.id,
      ...(["operations", "technology", "member"].includes(login)
        ? [technologyBusiness.id]
        : []),
    ])
      await db.businessMembership.upsert({
        where: { businessId_userId: { businessId, userId: person.id } },
        update: {},
        create: {
          businessId,
          userId: person.id,
          role: person.role,
          center: person.center,
          centerAccess: person.centerAccess,
        },
      });
  }
}
console.log(
  "Created 7 local role accounts and 7 businesses. Existing passwords and membership decisions unchanged. No fabricated client cases, tasks, payments, or performance data.",
);
await db.$disconnect();
