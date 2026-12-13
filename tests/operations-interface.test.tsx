import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { JSDOM } from "jsdom";
import { db } from "../lib/db.ts";
const prefix = `Operational interface ${Date.now()}`;
test("Rendered operational workspace: rollout, source preview, disabled commands, identity mapping, team mapping, and layout persistence", async () => {
  const owner = await db.user.findUniqueOrThrow({
    where: { email: "executive@bizcore.local" },
  });
  const business = await db.business.create({
    data: {
      ownerId: owner.id,
      name: prefix,
      industry: "Tax services",
      industryKey: "tax",
    },
  });
  const stamp = new Date().toISOString();
  const contact = await db.contact.create({
    data: {
      businessId: business.id,
      ownerId: owner.id,
      name: `${prefix} contact`,
      email: `${randomUUID()}@example.test`,
      stage: "Client",
    },
  });
  await db.atdConnection.create({
    data: {
      businessId: business.id,
      tenantId: `tenant-${randomUUID()}`,
      remoteBusinessId: randomUUID(),
      origin: process.env.TAXCORE_ORIGIN ?? "https://www.americastaxdr.com",
      sealedToken: "unused-ui-fixture-not-a-real-token",
      state: "Connected",
      lastSyncedAt: new Date(),
      lastCheckedAt: new Date(),
      data: {
        version: 1,
        totals: {
          clients: 1,
          onboarding: 0,
          onboardingComplete: 0,
          applications: 0,
        },
        clientMetrics: { inProgress: 1, registeredClients: 1 },
        clients: [],
        onboarding: [],
        applications: [],
        returnActivity: [
          {
            id: "ui-intake",
            name: `${prefix} taxpayer`,
            status: "SUBMITTED",
            updatedAt: stamp,
            returns: [
              {
                id: "ui-return-2026",
                taxYear: 2026,
                status: "IN_PREP",
                updatedAt: stamp,
              },
              {
                id: "ui-return-2025",
                taxYear: 2025,
                status: "IRS_ACCEPTED",
                updatedAt: stamp,
              },
            ],
          },
        ],
      },
    },
  });
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000",
  });
  for (const name of [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "HTMLInputElement",
    "MutationObserver",
    "Event",
    "MouseEvent",
    "FormData",
    "getComputedStyle",
  ])
    Object.defineProperty(globalThis, name, {
      value: (dom.window as unknown as Record<string, unknown>)[name],
      configurable: true,
    });
  const original = globalThis.fetch;
  let cookie = "";
  globalThis.fetch = async (input, init) => {
    const r = await original(
      new URL(
        String(input),
        process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000",
      ),
      {
        ...init,
        headers: { ...init?.headers, Cookie: cookie },
      },
    );
    if (process.env.BIZCORE_UI_TRACE)
      console.info(
        "UI request",
        init?.method ?? "GET",
        new URL(
          String(input),
          process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000",
        ).pathname,
        r.status,
      );
    const c = r.headers.get("set-cookie");
    if (c) cookie = c.split(";")[0];
    return r;
  };
  const { render, screen, within, fireEvent, waitFor, cleanup } =
    await import("@testing-library/react");
  const page = (await import("../app/workspace.tsx")).default;
  const click = async (element: HTMLElement) => {
    fireEvent.click(element);
    await new Promise((resolve) => setTimeout(resolve, 10));
  };
  const change = (element: HTMLElement, value: string) =>
    fireEvent.change(element, { target: { value } });
  try {
    render(createElement(page));
    await screen.findByLabelText("Work email");
    change(screen.getByLabelText("Work email"), "executive@bizcore.local");
    change(screen.getByLabelText("Password"), process.env.SEED_PASSWORD!);
    await click(screen.getByRole("button", { name: /Sign in to workspace/ }));
    await screen.findByRole("heading", { name: "Your business, at a glance." });
    change(screen.getByLabelText("Business workspace"), business.id);
    await waitFor(() =>
      assert.equal(
        (screen.getByLabelText("Business workspace") as HTMLSelectElement)
          .value,
        business.id,
      ),
    );
    fireEvent.change(screen.getByLabelText("Workspace view"), {
      target: { value: "Tax Clients" },
    });
    await screen.findByRole("heading", { name: "Set up your tax workspace" });
    assert.ok(!screen.queryByRole("alert"));
    assert.ok(
      !screen.queryByRole("button", { name: "Load verified snapshot" }),
    );
    await click(
      screen.getByRole("button", { name: "Open Integration Controls" }),
    );
    await screen.findByRole("tab", { name: "Integration Controls" });
    await screen.findByRole("heading", { name: "Rollout switches" });
    await click(
      screen.getByLabelText("Enable the tax client workspace preview"),
    );
    await click(screen.getByRole("button", { name: "Save rollout controls" }));
    await waitFor(async () =>
      assert.equal(
        (
          await db.operationalSettings.findUniqueOrThrow({
            where: { businessId: business.id },
          })
        ).taxPreview,
        true,
      ),
    );
    fireEvent.change(screen.getByLabelText("Workspace view"), {
      target: { value: "Tax Clients" },
    });
    await screen.findByRole("tab", { name: "Tax Clients" });
    await screen.findByRole("heading", { name: "No matching return profiles" });
    await click(screen.getByRole("button", { name: "Load verified snapshot" }));
    await waitFor(() =>
      assert.equal(
        screen.getAllByRole("button", { name: `${prefix} taxpayer` }).length,
        2,
      ),
    );
    await click(
      screen.getAllByRole("button", { name: `${prefix} taxpayer` })[0],
    );
    let dialog = screen.getByRole("dialog");
    assert.ok(
      within(dialog).getByText(
        /Detailed return actions require your own verified operational actor connection/,
      ),
    );
    change(within(dialog).getByLabelText("BizCore contact"), contact.id);
    await click(
      within(dialog).getByRole("button", { name: "Save identity link" }),
    );
    await waitFor(async () =>
      assert.equal(
        await db.externalEntityLink.count({
          where: { businessId: business.id, localId: contact.id },
        }),
        1,
      ),
    );
    await click(within(dialog).getByRole("button", { name: "Close dialog" }));
    await click(screen.getByRole("button", { name: "Overview" }));
    fireEvent.change(screen.getByLabelText("Workspace view"), {
      target: { value: "Tax Finance" },
    });
    await screen.findByRole("tab", { name: "Tax Finance" });
    await screen.findByRole("heading", { name: "No imported tax invoices" });
    // This test never invokes source finance or sends a message.
    fireEvent.change(screen.getByLabelText("Workspace view"), {
      target: { value: "Team Portals" },
    });
    await screen.findByRole("tab", { name: "Team Portals" });
    await screen.findByRole("heading", { name: "No portal identities mapped" });
    await click(screen.getByRole("button", { name: "Map portal member" }));
    dialog = screen.getByRole("dialog");
    change(within(dialog).getByLabelText("Source membership ID"), "ui-leader");
    change(within(dialog).getByLabelText("Display name"), `${prefix} leader`);
    await click(
      within(dialog).getByRole("button", { name: "Save identity mapping" }),
    );
    await waitFor(
      () =>
        assert.equal(document.querySelector('[role="dialog"]') === null, true),
      {
        timeout: 5000,
        onTimeout: () =>
          new Error(
            document.querySelector('[role="dialog"]')?.textContent ??
              "Dialog state unavailable",
          ),
      },
    );
    await screen.findByText(`${prefix} leader`);
    fireEvent.change(screen.getByLabelText("Workspace view"), {
      target: { value: "Company Communications" },
    });
    await screen.findByRole("tab", { name: "Company Communications" });
    await screen.findByRole("heading", { name: "No matching email activity" });
    fireEvent.change(screen.getByLabelText("Workspace view"), {
      target: { value: "Management Overview" },
    });
    await screen.findByRole("tab", { name: "Management Overview" });
    await screen.findByRole("heading", { name: "Finance overview" });
    await click(screen.getByRole("button", { name: "Customize dashboard" }));
    await click(screen.getByLabelText("Finance overview"));
    change(screen.getByLabelText("Width of Assigned workload"), "half");
    change(screen.getByLabelText("Task view"), "exceptions");
    await click(screen.getByRole("button", { name: "Save dashboard layout" }));
    await waitFor(() =>
      assert.ok(
        !screen.queryByRole("heading", { name: "Your dashboard layout" }),
      ),
    );
    assert.ok(!screen.queryByRole("heading", { name: "Finance overview" }));
    const pref = await db.dashboardPreference.findUniqueOrThrow({
      where: {
        businessId_userId_dashboard: {
          businessId: business.id,
          userId: owner.id,
          dashboard: "management",
        },
      },
    });
    assert.ok(!pref.widgets.includes("finance"));
    assert.equal((pref.layout as Record<string, string>).capacity, "half");
    assert.equal(
      (pref.filters as Record<string, string>).taskView,
      "exceptions",
    );
    await click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByRole("heading", { name: "Delivery and exceptions" });
    assert.ok(!screen.queryByRole("heading", { name: "Finance overview" }));
  } finally {
    cleanup();
    globalThis.fetch = original;
    dom.window.close();
    await db.audit.deleteMany({ where: { businessId: business.id } });
    await db.contact.deleteMany({ where: { businessId: business.id } });
    await db.atdConnection.deleteMany({ where: { businessId: business.id } });
    await db.business.delete({ where: { id: business.id } });
    await db.$disconnect();
  }
});
