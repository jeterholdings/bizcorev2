import type { CenterPermission } from "./config";
export const optionalCapabilities = {
  attendance: { label: "Clocked attendance", modules: ["Attendance Tracking"] },
  hiring: { label: "Hiring", modules: ["Talent Management", "Hiring Roles"] },
  investments: {
    label: "Investment tracking",
    modules: ["Money & Investments"],
  },
  email: {
    label: "Email marketing",
    modules: ["Email Campaigns", "Email Templates", "Email Marketing"],
  },
  creators: {
    label: "Creator partnerships",
    modules: ["Influencer Marketing", "Creator Deliverables"],
  },
} as const;
export type WorkspaceConfig = {
  profile?: { teamSize: string; operatingModel: string };
  disabled?: string[];
  teams?: Record<string, string[]>;
  permissions?: Record<string, Record<string, CenterPermission>>;
};
export function workspaceConfig(value: unknown): WorkspaceConfig {
  return value && typeof value === "object" ? (value as WorkspaceConfig) : {};
}
export function moduleEnabled(value: unknown, module: string) {
  const config = workspaceConfig(value);
  return !Object.entries(optionalCapabilities).some(
    ([key, item]) =>
      config.disabled?.includes(key) &&
      (item.modules as readonly string[]).includes(module),
  );
}
export function capabilityRecommendations(profile: WorkspaceConfig["profile"]) {
  return {
    attendance: profile?.teamSize !== "Solo",
    hiring: profile?.teamSize !== "Solo",
    investments: false,
    email:
      profile?.operatingModel === "Online" ||
      profile?.operatingModel === "Hybrid",
    creators: false,
  };
}

export function initialWorkspaceConfig(
  profile: WorkspaceConfig["profile"],
): WorkspaceConfig {
  const normalized = {
    teamSize: ["Solo", "2–10", "11–50", "51+"].includes(profile?.teamSize ?? "")
      ? profile!.teamSize
      : "Unspecified",
    operatingModel: ["Online", "In person", "Hybrid"].includes(
      profile?.operatingModel ?? "",
    )
      ? profile!.operatingModel
      : "Unspecified",
  };
  return {
    profile: normalized,
    disabled: Object.entries(capabilityRecommendations(normalized))
      .filter(([, enabled]) => !enabled)
      .map(([key]) => key),
    permissions: {},
    teams: {},
  };
}
