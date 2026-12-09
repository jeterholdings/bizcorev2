import "dotenv/config";
import { db } from "../lib/db.ts";
import { hashPassword } from "../lib/password.ts";
const email = process.env.BOOTSTRAP_EMAIL?.trim().toLowerCase();
const password = process.env.BOOTSTRAP_PASSWORD;
if (!email?.includes("@") || !password || password.length < 16)
  throw new Error(
    "Set BOOTSTRAP_EMAIL and BOOTSTRAP_PASSWORD (minimum 16 characters)",
  );
try {
  await db.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { email } });
    if (existing)
      throw new Error(
        "Bootstrap account already exists; credentials were not changed",
      );
    const user = await tx.user.create({
      data: {
        email,
        name: process.env.BOOTSTRAP_NAME ?? "Business Owner",
        passwordHash: hashPassword(password),
        role: "EXECUTIVE",
        center: "Executive",
        title: "Chief Executive Officer",
      },
    });
    const business = await tx.business.create({
      data: {
        name: process.env.BOOTSTRAP_BUSINESS ?? "America’s Tax Doctor",
        industry: "Tax services",
        ownerId: user.id,
      },
    });
    await tx.businessMembership.create({
      data: {
        businessId: business.id,
        userId: user.id,
        role: "EXECUTIVE",
        center: "Executive",
      },
    });
  });
  console.log(
    "Production owner and initial business created. No test data added.",
  );
} finally {
  await db.$disconnect();
}
