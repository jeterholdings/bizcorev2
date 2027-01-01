import { spawnSync } from "node:child_process";
const run = (cmd, args) => {
  const result = spawnSync(cmd, args, { stdio: "inherit", env: process.env });
  if (result.status !== 0) process.exit(result.status ?? 1);
};
const environment = process.env.APP_ENV;
if (!["staging", "production"].includes(environment))
  throw new Error(
    "Set APP_ENV explicitly to staging or production for this deployment",
  );
if (
  !process.env.DATABASE_URL ||
  /(?:localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL)
)
  throw new Error(
    "Deployments require their own hosted PostgreSQL DATABASE_URL",
  );
if (environment === "production" && process.env.SEED_STAGING === "true")
  throw new Error("Test seeding is prohibited in production");
if (Buffer.from(process.env.ATD_ENCRYPTION_KEY ?? "", "base64").length !== 32)
  throw new Error("Configure a persistent 32-byte base64 ATD_ENCRYPTION_KEY");
run("npx", ["prisma", "generate"]);
if (environment === "production")
  run("node", ["--import", "tsx", "scripts/check-notification-email.ts"]);
run("npm", ["run", "typecheck"]);
run("npx", ["prisma", "migrate", "deploy"]);
if (environment === "staging" && process.env.SEED_STAGING === "true")
  run("npm", ["run", "db:seed"]);
run("npx", ["next", "build"]);
