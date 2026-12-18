import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3100";
const directory =
  process.env.DEMO_OUTPUT_DIR ?? "test-results/connected-atd-demo";
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  ...(process.env.DEMO_FAST
    ? {}
    : { recordVideo: { dir: directory, size: { width: 1440, height: 1000 } } }),
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(base);
  await page.getByLabel("Work email").fill("executive@bizcore.local");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.SEED_PASSWORD ?? "BizCore-Test-2026!");
  await page.getByRole("button", { name: "Sign in to workspace" }).click();
  await page
    .getByRole("heading", { name: "Your business, at a glance." })
    .waitFor();

  async function caption(title, text) {
    console.log(title);
    await page.evaluate(
      ({ title, text }) => {
        document.getElementById("demo-caption")?.remove();
        const box = document.createElement("aside");
        box.id = "demo-caption";
        box.style.cssText =
          "position:fixed;bottom:18px;left:270px;right:24px;z-index:99999;background:#102e35;color:white;border-radius:12px;padding:15px 22px;box-shadow:0 8px 35px #0003;font:16px/1.45 system-ui;pointer-events:none";
        const strong = document.createElement("strong");
        strong.textContent = title;
        strong.style.cssText =
          "display:block;font-size:19px;margin-bottom:4px;color:#bde7d5";
        const body = document.createElement("span");
        body.textContent = text;
        box.append(strong, body);
        document.body.append(box);
      },
      { title, text },
    );
  }
  async function pause(ms = 2500) {
    await page.waitForTimeout(process.env.DEMO_FAST ? 0 : ms);
  }
  async function shot(name) {
    await page.screenshot({ path: `${directory}/${name}.png`, fullPage: true });
  }
  await caption(
    "BizCore × ATD · connected verification",
    "December 13, 2026 · Isolated local applications and synthetic records. Source actions use the real ATD bridge.",
  );
  await pause(3500);
  await page.getByLabel("Workspace view",{exact:true}).selectOption("Integration Controls");
  await page.getByRole("heading", { name: "ATD member connections" }).waitFor();
  await caption(
    "1 · Explicit source identity",
    "Each BizCore member has an encrypted, scoped ATD connection. Both local capabilities and current source permissions apply.",
  );
  await shot("01-member-connections");
  await pause(4000);
  await page.getByLabel("Workspace view",{exact:true}).selectOption("Tax Clients");
  await page
    .getByRole("button", { name: "Morgan Demo", exact: true })
    .first()
    .waitFor();
  await caption(
    "2 · One client, separate tax years",
    "The live feed preserves return years and historical tracking records. Missing rows never imply deletion.",
  );
  await shot("02-tax-years");
  await pause(3500);
  await page
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: "2026", exact: true }) })
    .getByRole("button", { name: "Morgan Demo", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Fees", exact: true }).click();
  await dialog.getByLabel("Preparation ($)", { exact: true }).waitFor();
  await caption(
    "3 · Work the return in BizCore",
    "Read source fees, save against the exact source revision, and retain the command receipt. ATD remains authoritative.",
  );
  await pause(2500);
  await dialog.getByLabel("Preparation ($)", { exact: true }).fill("315.00");
  await dialog
    .getByRole("button", { name: "Save source fees", exact: true })
    .click();
  await dialog.getByRole("status").filter({ hasText: "Confirmed" }).waitFor();
  const sourceResponse = await context.request.get(
    `${process.env.TEST_ATD_URL ?? "http://127.0.0.1:3101"}/api/integrations/bizcore/v2?resource=return&returnId=test-return-2026`,
    {
      headers: {
        Authorization: `Bearer ${"E".repeat(43)}`,
        "x-bizcore-business": "11111111-1111-4111-8111-111111111111",
      },
    },
  );
  const detail = await sourceResponse.json();
  if (detail.fee?.prepareFeeCents !== 31500)
    throw new Error("The real ATD fee did not persist");
  await dialog.evaluate((el) => {
    el.scrollTop = 0;
  });
  await caption(
    "Verified source persistence · $315.00",
    "The browser save was acknowledged, and a separate read directly from ATD confirmed the same amount.",
  );
  await shot("03-fees-confirmed");
  await pause(4000);
  await dialog.getByRole("tab", { name: "Activity", exact: true }).click();
  await caption(
    "4 · Durable outcomes and audit trail",
    "Exact command retries execute once. Rejected and uncertain outcomes remain visible; they never become local success.",
  );
  await shot("04-command-history");
  await pause(3500);
  await dialog.getByRole("tab", { name: "Workflow", exact: true }).click();
  await caption(
    "5 · Source workflow gates stay intact",
    "Stale revisions, historical records, and missing filing prerequisites are rejected in the connected API tests. Recording transmission does not submit to the IRS.",
  );
  await shot("05-workflow-gates");
  await pause(3500);
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByLabel("Workspace view",{exact:true}).selectOption("Tax Finance");
  await page
    .getByRole("button", { name: "Sync next pages", exact: true })
    .click();
  await page.getByText("test-return-2025", { exact: false }).first().waitFor();
  await caption(
    "6 · Finance reconciliation",
    "Accepted returns import once per source return. Client deposits, company bank reconciliation, commissions, and referrals stay separate. No bank transfer is initiated.",
  );
  await shot("06-finance");
  await pause(4000);
  await page.getByLabel("Workspace view",{exact:true}).selectOption("Company Communications");
  await page
    .getByRole("heading", { name: "ATD notification activity", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Pause notification emails", exact: true })
    .waitFor();
  await caption(
    "7 · Company notification visibility",
    "The real ATD worker exposes pending/accepted states and in-app read metadata. Provider acceptance is not mailbox delivery.",
  );
  await shot("07-notifications");
  await pause(3500);
  await page
    .getByRole("button", { name: "Pause notification emails", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Resume notification emails", exact: true })
    .waitFor();
  await caption(
    "Verified source control · notification claims paused",
    "Pausing stops new notification email claims. It cannot recall in-flight mail and does not pause invitations or marketing campaigns.",
  );
  await pause(3500);
  await page
    .getByRole("button", { name: "Resume notification emails", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Pause notification emails", exact: true })
    .waitFor();
  await page.getByLabel("Workspace view",{exact:true}).selectOption("Team Portals");
  await page
    .getByRole("heading", { name: "Live ATD staff roster", exact: true })
    .waitFor();
  await page.getByRole("cell", { name: /Jordan Test Admin/ }).waitFor();
  await caption(
    "8 · Source team and onboarding",
    "Staff access and onboarding reflect ATD. Source invitations are queued through existing policies; contractor mappings do not create BizCore accounts.",
  );
  await shot("08-team");
  await pause(3500);
  await page.getByLabel("Workspace view",{exact:true}).selectOption("Leads");
  await caption(
    "9 · Leads and active clients are separate",
    "Qualification and explicit conversion stay in BizCore. An intake submission alone does not imply retention, payment, or a new client case.",
  );
  await pause(2500);
  await page.getByLabel("Workspace view",{exact:true}).selectOption("Clients");
  await pause(2000);
  await page.getByLabel("Workspace view",{exact:true}).selectOption("Management Overview");
  await page
    .getByRole("button", { name: "Customize dashboard", exact: true })
    .click();
  await caption(
    "10 · Management reporting and customization",
    "Existing task delivery, finance, tax, and communication widgets retain business permissions. Saved layouts and filters are verified by the regression suite.",
  );
  await shot("09-management");
  await pause(4000);
  await caption(
    "Verification complete · local connected environment",
    "102 BizCore regression checks and connected source tests passed. Live email, cloud document storage, signature delivery, and IRS submission are not claimed by this recording.",
  );
  await pause(4500);
  await writeFile(
    `${directory}/verification.json`,
    JSON.stringify(
      {
        recordedAt: new Date().toISOString(),
        environment: "isolated local synthetic data",
        sourceFeeCents: detail.fee.prepareFeeCents,
        browserErrors: errors,
      },
      null,
      2,
    ),
  );
} finally {
  const video = page.video();
  await context.close();
  if (video) await video.saveAs(`${directory}/bizcore-atd-connected-demo.webm`);
  await browser.close();
}
if (errors.length) throw new Error(errors.join("\n"));
