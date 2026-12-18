import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3120";
if (!["127.0.0.1", "localhost"].includes(new URL(base).hostname))
  throw Error("Synthetic browser verification is local only");
await mkdir("test-results/team-portal", { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const errors = [];
try {
  for (const role of ["lead", "doctor", "aide"]) {
    const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
      }),
      page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(25000);
    await page.goto(base);
    await page.getByLabel("Work email").fill(`${role}@portal.example.test`);
    await page
      .getByLabel("Password", { exact: true })
      .fill("Portal-Example-2026!");
    await page.getByRole("button", { name: /Sign in to workspace/ }).click();
    await page.waitForURL("**/team?businessId=*");
    await page.getByRole("heading", { name: "Your team workspace" }).waitFor();
    const navigation = page.getByRole("navigation", {
      name: "Team portal sections",
    });
    if (role === "lead") {
      await navigation
        .getByRole("button", { name: "Team", exact: true })
        .click();
      await page
        .getByRole("cell")
        .filter({ hasText: "Example doctor" })
        .waitFor();
      assert.equal(
        await page
          .getByRole("cell")
          .filter({ hasText: "Example outsider" })
          .count(),
        0,
      );
    }
    if (role === "doctor")
      assert.equal(
        await navigation
          .getByRole("button", { name: "Team", exact: true })
          .count(),
        0,
      );
    await navigation
      .getByRole("button", { name: "Clients & returns", exact: true })
      .click();
    await page.getByRole("heading", { name: "Tax client workspace" }).waitFor();
    await page
      .getByRole("button", { name: "Morgan Demo", exact: true })
      .first()
      .click();
    await page
      .getByRole("heading", { name: "Assignment", exact: true })
      .waitFor();
    await page.screenshot({
      path: `test-results/team-portal/${role}-client.png`,
      fullPage: true,
    });
    // Return detail is in a side panel. Close it before changing portal sections.
    await page
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    await navigation
      .getByRole("button", { name: "Training", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Example training", exact: true })
      .waitFor();
    await navigation
      .getByRole("button", { name: "Support", exact: true })
      .click();
    await page.getByRole("heading", { name: "Support", exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: `test-results/team-portal/${role}-mobile.png`,
      fullPage: true,
    });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      ),
      false,
      `${role} mobile overflow`,
    );
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "Desktop/mobile portal navigation and real role sign-in verified for lead, doctor and aide.",
  );
} finally {
  await browser.close();
}
