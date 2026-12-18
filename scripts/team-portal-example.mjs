/** Two real applications, disposable local databases and synthetic identities only. */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import { resolve } from "node:path";
const root = process.cwd(),
  atd = resolve(process.env.ATD_CHECKOUT ?? "../AmericasTaxDoctor");
const directory = resolve(".local/team-portal");
mkdirSync(directory, { recursive: true });
const username = process.env.USER ?? "tammy";
const pg =
  process.env.PORTAL_TEST_PG ??
  `postgresql://${encodeURIComponent(username)}@127.0.0.1:54329`;
const base = new URL(pg);
if (!["127.0.0.1", "localhost"].includes(base.hostname))
  throw Error("Example requires local PostgreSQL");
const local = `${pg}/bizcore_team_portal_test`,
  source = `${pg}/atd_team_portal_test`;
const common = {
  ...process.env,
  SEED_PASSWORD: "Portal-Example-2026!",
  ATD_TEST_DATABASE_URL: source,
  TEST_BASE_URL: "http://127.0.0.1:3120",
  TEST_ATD_URL: "http://127.0.0.1:3121",
};
const localEnv = {
  ...common,
  DATABASE_URL: local,
  DIRECT_URL: local,
  DATABASE_URL_UNPOOLED: local,
  APP_ENV: "staging",
  SEED_STAGING: "true",
  TAXCORE_ORIGIN: common.TEST_ATD_URL,
  ATD_BUSINESS_ID: "",
  ATD_TENANT_ID: "",
  ATD_REMOTE_BUSINESS_ID: "",
  BIZCORE_NEXT_DIST_DIR: ".next-portal-test",
  ATD_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
};
const sourceEnv = {
  ...common,
  DATABASE_URL: source,
  DATABASE_DIRECT_URL: source,
  DATABASE_ADMIN_URL: source,
  DIRECT_URL: source,
  DATABASE_URL_UNPOOLED: source,
  APP_URL: common.TEST_ATD_URL,
  BIZCORE_ATD_TENANT_ID: "bizcore-e2e-tenant",
  BIZCORE_ATD_BUSINESS_ID: "11111111-1111-4111-8111-111111111111",
  BETTER_AUTH_SECRET: "synthetic-local-test-secret-at-least-32-characters",
  DATA_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString("base64"),
  EMAIL_DELIVERY_ENABLED: "false",
  RESEND_API_KEY: "",
  ATD_NEXT_DIST_DIR: ".next-portal-test",
};
// Use the caller's supported Node version. No environment credentials are copied to either app.
function run(args, cwd, env, label) {
  const fd = openSync(`${directory}/${label}.log`, "w");
  const r = spawnSync(process.execPath, args, {
    cwd,
    env,
    stdio: ["ignore", fd, fd],
  });
  if (r.status !== 0)
    throw Error(`${label} failed; inspect .local/team-portal/${label}.log`);
}
if (process.argv.includes("--setup")) {
  for (const name of ["bizcore_team_portal_test", "atd_team_portal_test"]) {
    const r = spawnSync(
      "createdb",
      ["--maintenance-db", `${pg}/postgres`, name],
      { stdio: "ignore" },
    );
    if (r.status !== 0 && r.status !== 1)
      throw Error("Unable to create local database");
  }
  run(
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    root,
    localEnv,
    "bizcore-migrate",
  );
  run(
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    atd,
    sourceEnv,
    "atd-migrate",
  );
  run(["--import", "tsx", "prisma/seed.ts"], root, localEnv, "bizcore-seed");
  run(
    ["--import", "tsx", "scripts/seed-connected-test.ts"],
    root,
    localEnv,
    "atd-seed",
  );
  run(
    ["--import", "tsx", "scripts/seed-team-portal.ts"],
    root,
    localEnv,
    "portal-seed",
  );
  console.log(
    "Synthetic portal fixtures prepared in two isolated local test databases.",
  );
}
const children = [];
function start(cwd, env, port, label) {
  const fd = openSync(`${directory}/${label}.log`, "w");
  const child = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "dev",
      "--webpack",
      "--hostname",
      "127.0.0.1",
      "--port",
      port,
    ],
    { cwd, env, stdio: ["ignore", fd, fd] },
  );
  children.push(child);
}
start(root, localEnv, "3120", "bizcore-app");
start(atd, sourceEnv, "3121", "atd-app");
const stop = () => {
  for (const child of children) child.kill("SIGTERM");
};
process.on("SIGINT", () => {
  stop();
  process.exit(0);
});
process.on("SIGTERM", () => {
  stop();
  process.exit(0);
});
async function ready(url) {
  for (let attempt = 0; attempt < 90; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (r.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw Error(`App did not start: ${url}`);
}
try {
  await Promise.all([
    ready(`${common.TEST_BASE_URL}/api/health`),
    ready(`${common.TEST_ATD_URL}/api/integrations/bizcore/v2`),
  ]);
  run(
    ["--import", "tsx", "--test", "tests/team-portal-connected.test.ts"],
    root,
    localEnv,
    "connected-tests",
  );
  console.log(
    "Connected portal checks passed. See .local/team-portal/connected-tests.log",
  );
  if (process.argv.includes("--serve")) {
    console.log(
      "Open http://127.0.0.1:3120 · lead@portal.example.test, doctor@portal.example.test, aide@portal.example.test · password: Portal-Example-2026!",
    );
    await new Promise(() => {});
  }
} finally {
  stop();
}
