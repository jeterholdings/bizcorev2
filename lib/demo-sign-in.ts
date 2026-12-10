import "server-only";

const demoAccounts = [
  { id: "executive", label: "Executive" },
  { id: "operations", label: "Operations" },
  { id: "technology", label: "Technology" },
  { id: "marketing", label: "Marketing" },
  { id: "hr", label: "HR" },
  { id: "member", label: "Team Member" },
  { id: "finance", label: "Finance" },
] as const;

export type DemoAccount = (typeof demoAccounts)[number];

function demoPassword() {
  const appEnv = process.env.APP_ENV;
  const local = !appEnv && process.env.NODE_ENV === "development";
  const staging = appEnv === "staging" && process.env.SEED_STAGING === "true";
  const password = process.env.SEED_PASSWORD;
  if ((local || staging) && password && password.length >= 12) return password;
}

export function availableDemoAccounts(): readonly DemoAccount[] {
  return demoPassword() ? demoAccounts : [];
}

export function demoCredentials(account: unknown) {
  const password = demoPassword();
  const selected = demoAccounts.find(({ id }) => id === account);
  if (password && selected) {
    return { email: `${selected.id}@bizcore.local`, password };
  }
}
