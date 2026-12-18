import type { Actor } from "./config";
import { canCenter, isExecutive, manages } from "./config";
import type { WorkRecord } from "./types";
import { HttpError } from "./errors";
export const projectModule = "Projects & Initiatives";
export const processModule = "Processes & SOPs";
export const issueModule = "Risks & Issues";
export const deliveryModules = ["Business Operations", "Service Delivery"];
export const operationsModules = [
  projectModule,
  processModule,
  issueModule,
  ...deliveryModules,
];
export const canManageOperations = (user: Actor) =>
  isExecutive(user) || (canCenter(user, "Operations") && manages(user));
export const isProject = (record: Pick<WorkRecord, "center" | "module">) =>
  record.module === projectModule &&
  ["Executive", "Operations"].includes(record.center);
export function canAccessLegacyProject(
  user: Actor,
  record: {
    center: string;
    module?: string;
    ownerId: string;
    creatorId: string;
  },
) {
  return (
    record.module === projectModule &&
    record.center === "Executive" &&
    canCenter(user, "Operations") &&
    (manages(user) ||
      record.ownerId === user.id ||
      record.creatorId === user.id)
  );
}
export function publishedProcess(record: {
  module?: string;
  status: string;
  archived: boolean;
}) {
  return (
    record.module === processModule &&
    !record.archived &&
    ["Active", "Approved"].includes(record.status)
  );
}
export function procedureSteps(fields: Record<string, unknown>) {
  const text = String(fields.steps ?? "").trim();
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^\d+[.)]\s*/, ""))
    .filter(Boolean);
}
export type Milestone = {
  id: string;
  title: string;
  dueDate: string;
  done: boolean;
  dependsOn: string;
};
export function milestones(
  fields: Record<string, unknown>,
  strict = false,
): Milestone[] {
  if (!fields.milestones)
    return fields.milestone
      ? [
          {
            id: "existing-milestone",
            title: String(fields.milestone),
            dueDate: "",
            done: false,
            dependsOn: "",
          },
        ]
      : [];
  try {
    const items =
      typeof fields.milestones === "string"
        ? JSON.parse(fields.milestones)
        : fields.milestones;
    if (!Array.isArray(items) || items.length > 40) throw new Error();
    const seen = new Set<string>();
    const complete = new Set<string>();
    return items.map((item: Record<string, unknown>) => {
      if (
        !item ||
        typeof item !== "object" ||
        typeof item.id !== "string" ||
        !item.id ||
        item.id.length > 100 ||
        seen.has(item.id) ||
        typeof item.title !== "string" ||
        !item.title.trim() ||
        item.title.length > 200 ||
        typeof item.done !== "boolean"
      )
        throw new Error();
      const dependency = String(item.dependsOn ?? ""),
        dueDate = String(item.dueDate ?? "");
      if (dependency && !seen.has(dependency)) throw new Error();
      if (item.done && dependency && !complete.has(dependency))
        throw new Error();
      if (
        dueDate &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) ||
          Number.isNaN(+new Date(dueDate)) ||
          new Date(dueDate).toISOString().slice(0, 10) !== dueDate)
      )
        throw new Error();
      seen.add(item.id);
      if (item.done) complete.add(item.id);
      return {
        id: item.id,
        title: item.title.trim(),
        done: item.done,
        dueDate,
        dependsOn: dependency,
      };
    });
  } catch {
    if (strict)
      throw new HttpError(
        400,
        "Enter up to 40 valid milestones; dependencies must refer to earlier milestones and be completed first",
      );
    return [];
  }
}
