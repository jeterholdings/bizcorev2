import type { User, Prisma } from "@prisma/client";
import { db } from "./db";
import { businessId } from "./business-context";
import { HttpError } from "./errors";
import {
  emptyPersonalWorkspace,
  validatePersonalWorkspace,
} from "./personal-workspace";
export async function personalWorkspaceSnapshot(u: User) {
  const preference = await db.workspacePreference.findUnique({
    where: { businessId_userId: { businessId: businessId(), userId: u.id } },
  });
  // Recheck financial and center access when reading saved preferences.
  let config = (preference?.config ??
    emptyPersonalWorkspace()) as unknown as ReturnType<
    typeof emptyPersonalWorkspace
  >;
  if (preference) {
    const { canCenter, financeAccess } = await import("./config");
    const saved = config as unknown as ReturnType<
      typeof emptyPersonalWorkspace
    >;
    config = {
      ...saved,
      dashboards: Object.fromEntries(
        Object.entries(saved.dashboards)
          .filter(([center]) => canCenter(u, center))
          .map(([center, dashboard]) => [
            center,
            {
              ...dashboard,
              collections: dashboard.collections?.map((collection) => ({
                ...collection,
                cards: collection.cards.filter(
                  (card) => card.source !== "commissions" || financeAccess(u),
                ),
              })),
              cards: dashboard.cards.filter(
                (card) => card.source !== "commissions" || financeAccess(u),
              ),
            },
          ]),
      ),
    } as unknown as ReturnType<typeof emptyPersonalWorkspace>;
  }
  return { config, version: preference?.version ?? 0 };
}
export async function personalWorkspaceMutation(
  u: User,
  action: string,
  b: Record<string, unknown>,
) {
  if (action === "profile") {
    if (
      Object.keys(b).some(
        (key) =>
          !["name", "title", "originalName", "originalTitle"].includes(key),
      )
    )
      throw new HttpError(
        400,
        "Only your display name and job title can be edited here",
      );
    if (
      typeof b.name !== "string" ||
      !b.name.trim() ||
      b.name.length > 120 ||
      typeof b.title !== "string" ||
      b.title.length > 160
    )
      throw new HttpError(400, "Provide a name and a valid job title");
    const result = await db.user.updateMany({
      where: {
        id: u.id,
        name: String(b.originalName),
        title: String(b.originalTitle),
      },
      data: { name: b.name.trim(), title: b.title.trim() },
    });
    if (!result.count)
      throw new HttpError(409, "Your profile changed. Refresh before saving.");
    return { saved: true };
  }
  if (Object.keys(b).some((key) => !["config", "version"].includes(key)))
    throw new HttpError(400, "Preferences only apply to your own workspace");
  const config = validatePersonalWorkspace(b.config, u);
  if (!Number.isInteger(b.version) || Number(b.version) < 0)
    throw new HttpError(400, "A preference version is required");
  const key = { businessId: businessId(), userId: u.id };
  if (b.version === 0) {
    try {
      return await db.workspacePreference.create({
        data: { ...key, config: config as unknown as Prisma.InputJsonValue },
      });
    } catch (error) {
      if ((error as { code?: string }).code === "P2002")
        throw new HttpError(409, "Preferences changed. Refresh before saving.");
      throw error;
    }
  }
  const result = await db.workspacePreference.updateMany({
    where: { ...key, version: Number(b.version) },
    data: {
      config: config as unknown as Prisma.InputJsonValue,
      version: { increment: 1 },
    },
  });
  if (!result.count)
    throw new HttpError(409, "Preferences changed. Refresh before saving.");
  return { saved: true };
}
