import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { JSDOM } from "jsdom";
import type { AtdView, AtdPerson } from "../lib/atd-types.ts";
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost",
});
for (const key of [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "MutationObserver",
  "Event",
  "MouseEvent",
  "getComputedStyle",
])
  Object.defineProperty(globalThis, key, {
    value: (dom.window as unknown as Record<string, unknown>)[key],
    configurable: true,
  });
const { render, screen, within, fireEvent, waitFor, cleanup } =
  await import("@testing-library/react");
const { AtdConsole } = await import("../app/atd-console.tsx");
const originalFetch = globalThis.fetch;
function fixture(count = 57): AtdView {
  const stamp = "2026-12-13T12:00:00Z";
  const rows = (prefix: string): AtdPerson[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `${prefix}-${i + 1}`,
      name: `${prefix} ${i + 1}`,
      status: i % 2 ? "Pending" : "Complete",
      createdAt: stamp,
      updatedAt: stamp,
    }));
  return {
    businessId: "business-a",
    businessName: "ATD test",
    connection: {
      tenantId: "tenant",
      remoteBusinessId: "remote",
      origin: "https://www.americastaxdr.com",
      state: "Connected",
      lastCheckedAt: stamp,
      lastSyncedAt: stamp,
      lastError: "",
    },
    configuration: {
      origin: "https://www.americastaxdr.com",
      localBusinessId: "business-a",
      expectedTenantId: "tenant",
      expectedRemoteBusinessId: "remote",
      allowed: true,
    },
    data: {
      version: 1,
      totals: {
        clients: 999,
        onboarding: 999,
        onboardingComplete: 10,
        applications: 999,
      },
      clientMetrics: { registeredClients: 999, inProgress: 999 },
      clients: rows("Client"),
      onboarding: rows("Doctor"),
      applications: rows("Applicant"),
      returnActivity: [
        {
          id: "household",
          name: "One household",
          status: "SUBMITTED",
          updatedAt: stamp,
          returns: Array.from({ length: count }, (_, i) => ({
            id: `return-${i}`,
            taxYear: 2000 + i,
            status: i % 2 ? "IN_PREP" : "IRS_ACCEPTED",
            updatedAt: stamp,
          })),
        },
      ],
    },
  };
}
let response = fixture();
async function mount() {
  response = fixture();
  globalThis.fetch = async () => Response.json(response);
  const result = render(
    createElement(AtdConsole, { businessId: "business-a" }),
  );
  await screen.findByText("Client 1");
  return result;
}
afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});
test("all four tabs render at most one page and paginate returns after flattening", async () => {
  await mount();
  for (const [tab, label] of [
    ["Clients", "Client"],
    ["Onboarding", "Doctor"],
    ["Applications", "Applicant"],
    ["Return activity", ""],
  ]) {
    fireEvent.click(screen.getByRole("button", { name: tab }));
    const nav = screen.getByRole("navigation", { name: `${tab} pagination` });
    assert.equal(screen.getAllByRole("row").length, 26);
    assert.match(within(nav).getByRole("status").textContent!, /1–25 of 57/);
    fireEvent.click(within(nav).getByRole("button", { name: "Next" }));
    assert.match(within(nav).getByRole("status").textContent!, /26–50 of 57/);
    if (label) assert.ok(screen.getByText(`${label} 26`));
    else assert.ok(screen.getByRole("cell", { name: "2025" }));
    fireEvent.click(within(nav).getByRole("button", { name: "Next" }));
    assert.equal(screen.getAllByRole("row").length, 8);
    assert.equal(
      (within(nav).getByRole("button", { name: "Next" }) as HTMLButtonElement)
        .disabled,
      true,
    );
  }
});
test("filters reset the page, use filtered counts, and handle no matches", async () => {
  await mount();
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.change(screen.getByLabelText("Search ATD activity"), {
    target: { value: "Client 57" },
  });
  assert.match(
    screen.getByRole("navigation", { name: "Clients pagination" }).textContent!,
    /1–1 of 1/,
  );
  assert.ok(screen.getByText("Client 57"));
  fireEvent.change(screen.getByLabelText("Search ATD activity"), {
    target: { value: "absent" },
  });
  assert.ok(screen.getByRole("heading", { name: "No matching ATD records" }));
  assert.match(
    screen.getByRole("navigation", { name: "Clients pagination" }).textContent!,
    /0–0 of 0/,
  );
  fireEvent.change(screen.getByLabelText("Search ATD activity"), {
    target: { value: "" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.change(screen.getByLabelText("ATD status filter"), {
    target: { value: "Pending" },
  });
  assert.match(
    screen.getByRole("navigation", { name: "Clients pagination" }).textContent!,
    /1–25 of 28/,
  );
});
test("return searches include tax year and return status with an accurate empty state", async () => {
  await mount();
  fireEvent.click(screen.getByRole("button", { name: "Return activity" }));
  fireEvent.change(screen.getByLabelText("Search ATD activity"), {
    target: { value: "2056" },
  });
  assert.equal(screen.getAllByRole("row").length, 2);
  fireEvent.change(screen.getByLabelText("Search ATD activity"), {
    target: { value: "missing" },
  });
  assert.ok(screen.getByText(/No matching ATD return profiles/));
});
test("page size and tab changes reset position, refresh clamps a shrinking snapshot", async () => {
  await mount();
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.change(screen.getByLabelText("ATD rows per page"), {
    target: { value: "10" },
  });
  assert.match(
    screen.getByRole("navigation", { name: "Clients pagination" }).textContent!,
    /1–10 of 57/,
  );
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.click(screen.getByRole("button", { name: "Onboarding" }));
  assert.ok(screen.getByText("Doctor 1"));
  for (let i = 0; i < 4; i++)
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
  response = fixture(3);
  fireEvent.click(screen.getByRole("button", { name: "Refresh from ATD" }));
  await waitFor(() =>
    assert.match(
      screen.getByRole("navigation", { name: "Onboarding pagination" })
        .textContent!,
      /1–3 of 3/,
    ),
  );
});
