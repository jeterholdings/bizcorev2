import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createElement } from "react";
import { emptyPersonalWorkspace } from "../lib/personal-workspace";
import { defaultTaskViews } from "../lib/task-customization";
import {
  navigationWorkspace,
  navigationDashboard,
} from "./fixtures/navigation-workspace";

test("role-based navigation, personal work, attendance, executive drill-down and business reset", async (t) => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost",
  });
  const originals = new Map<string, PropertyDescriptor | undefined>();
  for (const key of [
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
  ]) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      value: (dom.window as unknown as Record<string, unknown>)[key],
      configurable: true,
    });
  }
  const { render, screen, within, fireEvent, cleanup, waitFor } =
    await import("@testing-library/react");
  const { default: App } = await import("../app/workspace");
  const originalFetch = globalThis.fetch;
  let workspace = navigationWorkspace();
  const writes: { path: string; body: Record<string, unknown> }[] = [];
  globalThis.fetch = async (input, init) => {
    const path = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (init?.method === "POST") writes.push({ path, body });
    if (path.endsWith("/attendance"))
      workspace.attendance = [
        {
          id: "clock",
          userId: "me",
          startedAt: "2026-12-15T09:00:00.000Z",
          endedAt: null,
          note: "",
        },
      ];
    return new Response(
      JSON.stringify(
        path.endsWith("/workspace")
          ? workspace
          : path.endsWith("/dashboard")
            ? navigationDashboard
            : {},
      ),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
  try {
    await t.test(
      "HR sees only its functions; clock-in updates Home; My work spans centers",
      async () => {
        cleanup();
        render(createElement(App));
        await screen.findByRole("heading", { name: "Your day, in focus." });
        const nav = within(
          screen.getByRole("navigation", { name: "Main navigation" }),
        );
        for (const name of [
          "Home",
          "People",
          "Hiring",
          "Availability",
          "Compensation",
          "My work",
          "Calendar",
          "Inbox",
        ])
          assert.ok(nav.getByRole("button", { name }));
        for (const name of [
          "Dashboard",
          "Overview",
          "Marketing",
          "Finance",
          "Development",
          "Customers",
        ])
          assert.equal(nav.queryByRole("button", { name }), null);
        assert.equal(screen.queryByLabelText("Center", { exact: true }), null);
        assert.equal(
          screen.queryByLabelText("Workspace view", { exact: true }),
          null,
        );
        fireEvent.click(screen.getByRole("button", { name: "Clock in" }));
        await screen.findByRole("button", { name: "Clock out" });
        assert.ok(writes.some((call) => call.path.endsWith("/attendance")));
        fireEvent.click(nav.getByRole("button", { name: "My work" }));
        await screen.findByRole("heading", { name: "My work" });
        assert.ok(
          screen.getByRole("row", { name: "Open My cross-center assignment" }),
        );
        assert.equal(
          screen.queryByRole("row", {
            name: "Open Another person's assignment",
          }),
          null,
        );
        assert.equal(nav.queryByRole("button", { name: "Workforce" }), null);
        fireEvent.click(nav.getByRole("button", { name: "Inbox" }));
        fireEvent.click(
          within(screen.getByRole("main")).getByRole("button", {
            name: "Notifications",
          }),
        );
        assert.ok(screen.getByText("Assignment updated"));
        cleanup();
      },
    );
    await t.test(
      "multiple granted centers expose grouped functions without other centers",
      async () => {
        workspace = navigationWorkspace("HR_MANAGER", "HR", ["Marketing"]);
        cleanup();
        render(createElement(App));
        await screen.findByRole("heading", { name: "Your day, in focus." });
        const nav = screen.getByRole("navigation", { name: "Main navigation" });
        assert.deepEqual(
          [...nav.querySelectorAll("summary")].map((el) => el.textContent),
          ["Marketing", "People / HR"],
        );
        const marketingGroup = [...nav.querySelectorAll("details")].find(
          (el) => el.querySelector("summary")?.textContent === "Marketing",
        )!;
        marketingGroup.open = true;
        fireEvent.click(
          within(marketingGroup).getByRole("button", {
            name: "Growth activities",
          }),
        );
        await screen.findByRole("heading", {
          name: "Growth activities",
        });
        assert.equal(
          within(nav).queryByRole("button", {
            name: "Content Studio",
          }),
          null,
        );
        assert.ok(
          within(nav)
            .getByRole("button", { name: "Growth activities" })
            .getAttribute("aria-current"),
        );
        assert.equal(
          within(nav).queryByRole("button", {
            name: "Tax delivery",
          }),
          null,
        );
        cleanup();
      },
    );
    await t.test(
      "executives see summaries and inspect records without departmental sidebar tools",
      async () => {
        workspace = navigationWorkspace("EXECUTIVE", "Executive");
        const savedViews = defaultTaskViews();
        savedViews.views[0].meMode = true;
        savedViews.views[0].layout = "Calendar";
        savedViews.views[0].showSubtasks = false;
        workspace.personalWorkspace = {
          version: 1,
          config: {
            ...emptyPersonalWorkspace(),
            taskViews: { "Executive:work": savedViews },
          },
        };

        cleanup();
        render(createElement(App));
        await screen.findByRole("heading", { name: "Needs your attention" });
        await screen.findByRole("heading", { name: "Business health" });
        const nav = within(
          screen.getByRole("navigation", { name: "Main navigation" }),
        );
        for (const name of [
          "Home",
          "Goals & priorities",
          "Decisions",
          "Operations",
          "Finance",
          "People / HR",
          "Marketing",
          "Technology",
          "Customers",
        ])
          assert.ok(nav.getByRole("button", { name }));
        for (const name of [
          "Hiring",
          "Payroll & Compensation",
          "Campaign Studio",
          "Dashboard",
        ])
          assert.equal(nav.queryByRole("button", { name }), null);
        assert.equal(screen.queryByRole("button", { name: "Clock in" }), null);
        fireEvent.click(screen.getByRole("button", { name: /Open work/ }));
        await screen.findByText("Another person's assignment");
        assert.ok(screen.getByText("My HR assignment"));
        fireEvent.click(nav.getByRole("button", { name: "Home" }));
        await screen.findByRole("heading", { name: "Needs your attention" });

        fireEvent.click(nav.getByRole("button", { name: "Finance" }));
        await screen.findByRole("heading", {
          name: "Finance overview",
        });
        fireEvent.click(screen.getByText("Finance quick links & tools"));
        fireEvent.click(
          screen.getByRole("button", { name: "Finance Register" }),
        );
        await screen.findByRole("heading", {
          name: "Income & expenses",
        });
        assert.equal(
          nav.queryByRole("button", { name: "Finance Register" }),
          null,
        );
        fireEvent.click(nav.getByRole("button", { name: "Home" }));
        await screen.findByRole("heading", { name: "Needs your attention" });
        workspace = navigationWorkspace("HR_MANAGER", "HR");
        fireEvent.change(screen.getByLabelText("Business workspace"), {
          target: { value: "business" },
        });
        await waitFor(() =>
          assert.ok(
            screen.getByRole("heading", { name: "Your day, in focus." }),
          ),
        );
        assert.equal(
          within(
            screen.getByRole("navigation", { name: "Main navigation" }),
          ).queryByRole("button", { name: "Finance" }),
          null,
        );
        cleanup();
      },
    );
  } finally {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
