import "dotenv/config";
import { db } from "../lib/db";
import { withBusiness } from "../lib/business-context";
import { syncFinance, dispatchCommands } from "../lib/operations";
import { HttpError } from "../lib/errors";
try {
  const selected = process.env.OPERATIONS_BUSINESS_ID;
  if (!selected)
    throw new HttpError(
      503,
      "Set OPERATIONS_BUSINESS_ID to the explicit workspace this worker may process",
    );
  const business = await db.business.findUnique({
    where: { id: selected },
    include: { owner: true },
  });
  if (!business?.owner?.active)
    throw new HttpError(403, "The configured workspace owner is unavailable");
  const result = await withBusiness(business.owner, selected, async (user) => ({
    sync: await syncFinance(user),
    dispatch: await dispatchCommands(user),
  }));
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(
    error instanceof HttpError
      ? error.message
      : "Operational sync failed. Review the integration state in BizCore.",
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
