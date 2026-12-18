/** Stable configuration keys; display names remain editable business data. */
export const industryProfiles = {
  general: {
    key: "general",
    version: 1,
    label: "General business",
    clientLabel: "Clients",
  },
  tax: {
    key: "tax",
    version: 1,
    label: "Tax practice",
    clientLabel: "Tax clients",
  },
} as const;

export function industryKey(industry: string): keyof typeof industryProfiles {
  return /^(tax|tax services|tax preparation|tax professionals|tax practice)$/i.test(
    industry.trim(),
  )
    ? "tax"
    : "general";
}

export function industryProfile(business: {
  industryKey?: string;
  industry: string;
}) {
  const key = business.industryKey ?? industryKey(business.industry);
  return key === "tax" ? industryProfiles.tax : industryProfiles.general;
}
