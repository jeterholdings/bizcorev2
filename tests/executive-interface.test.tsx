import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { JSDOM } from "jsdom";
import { executiveWorkspace } from "./fixtures/executive-workspace";
import { navigationDashboard } from "./fixtures/navigation-workspace";

test("consolidated executive screens preserve goals, decisions and source navigation", async (t) => {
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
  const { render, screen, within, fireEvent, waitFor, cleanup } =
    await import("@testing-library/react");
  const { ExecutiveGoals } = await import("../app/executive-goals");
  const { ExecutiveDecisions } = await import("../app/executive-decisions");
  const { default: App } = await import("../app/workspace");
  const data = executiveWorkspace();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (path) =>
    new Response(
      JSON.stringify(
        String(path).endsWith("/workspace")
          ? data
          : String(path).endsWith("/dashboard")
            ? navigationDashboard
            : {},
      ),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  const change = (
    label: string,
    value: string,
    root: Pick<typeof screen, "getByLabelText"> = screen,
  ) => fireEvent.change(root.getByLabelText(label), { target: { value } });
  try {
    await t.test(
      "all legacy goal types are consolidated and a new goal saves linked work",
      async () => {
        const calls: { action: string; body: Record<string, unknown> }[] = [];
        render(
          createElement(ExecutiveGoals, {
            data,
            busy: false,
            error: "",
            save: async (action, body) => {
              calls.push({ action, body: body as Record<string, unknown> });
              return {};
            },
            openTask: () => {},
            openRecord: () => {},
          }),
        );
        for (const name of [
          "Increase retention",
          "Improve collections",
          "Improve accountability",
        ])
          assert.ok(screen.getByRole("button", { name }));
        assert.equal(
          screen.queryByRole("button", { name: "Business Portfolio" }),
          null,
        );
        fireEvent.click(screen.getByRole("button", { name: "New goal" }));
        const dialog = within(
          screen.getByRole("dialog", { name: "New business goal" }),
        );
        change("Goal", "Reduce late work", dialog);
        change("Measurable target", "Reduce late delivery by 20%", dialog);
        change("Success measure", "Overdue assignments", dialog);
        change("Target date", "2027-04-01", dialog);
        change("Reported progress (%)", "15", dialog);
        change("Linked assignments", "My cross-center assignment", dialog);
        fireEvent.submit(
          dialog.getByRole("button", { name: "Save goal" }).closest("form")!,
        );
        await waitFor(() => assert.ok(!screen.queryByRole("dialog")));
        assert.equal(calls[0].action, "goals");
        assert.equal(calls[0].body.title, "Reduce late work");
        assert.deepEqual(
          (calls[0].body.fields as Record<string, unknown>).linkedTaskIds,
          ["My cross-center assignment"],
        );
        cleanup();
        window.history.replaceState({}, "", "/");
      },
    );
    await t.test(
      "decisions deduplicate source briefs and include recorded outcomes",
      async () => {
        const reviews: string[] = [];
        render(
          createElement(ExecutiveDecisions, {
            data,
            busy: false,
            error: "",
            save: async () => ({}),
            request: () => {},
            review: (approval) => reviews.push(approval.id),
            openRecord: () => {},
            openTask: () => {},
          }),
        );
        assert.equal(
          screen.queryByRole("article", {
            name: "Decision: Approval source brief",
          }),
          null,
        );
        const escalation = screen.getByRole("article", {
          name: "Decision: Resolve a delivery delay",
        });
        fireEvent.click(
          within(escalation).getByRole("button", { name: "Review request" }),
        );
        assert.deepEqual(reviews, ["escalation"]);
        change("Decision status", "Recorded");
        assert.ok(
          screen.getByRole("article", { name: "Decision: Focus on retention" }),
        );
        assert.ok(screen.getByText("Prioritize retention this quarter"));
        cleanup();
        window.history.replaceState({}, "", "/");
      },
    );
    await t.test(
      "Inbox opens the exact decision rather than a duplicate task or queue",
      async () => {
        render(createElement(App));
        await screen.findByRole("heading", { name: "Needs your attention" });
        const nav = within(
          screen.getByRole("navigation", { name: "Main navigation" }),
        );
        fireEvent.click(nav.getByRole("button", { name: "Inbox" }));
        fireEvent.click(
          within(screen.getByRole("main")).getByRole("button", {
            name: "Notifications",
          }),
        );
        fireEvent.click(
          screen.getByText("Escalation requested: Resolve a delivery delay"),
        );
        const target = await screen.findByRole("article", {
          name: "Decision: Resolve a delivery delay",
        });
        await waitFor(() => assert.ok(document.activeElement === target));
        assert.equal(
          screen.queryByRole("dialog", { name: "Task details" }),
          null,
        );
        fireEvent.click(
          within(target).getByRole("button", {
            name: "Open assignment: My cross-center assignment",
          }),
        );
        await screen.findByRole("dialog", { name: "Task details" });
        cleanup();
        window.history.replaceState({}, "", "/");
      },
    );
    await t.test(
      "Home review opens the same request and goals no longer show split module tools",
      async () => {
        render(createElement(App));
        await screen.findByRole("heading", { name: "Needs your attention" });
        const attention = screen
          .getByRole("heading", { name: "Needs your attention" })
          .closest("section")!;
        const request = within(attention)
          .getByText("Resolve a delivery delay")
          .closest("article")!;
        fireEvent.click(
          within(request).getByRole("button", { name: "Review request" }),
        );
        const dialog = await screen.findByRole("dialog", {
          name: "Review approval request",
        });
        assert.ok(within(dialog).getByText("Authorize a different supplier"));
        assert.ok(within(dialog).getByText("My cross-center assignment"));
        fireEvent.click(
          within(dialog).getByRole("button", { name: "Close dialog" }),
        );
        fireEvent.click(
          within(
            screen.getByRole("navigation", { name: "Main navigation" }),
          ).getByRole("button", { name: "Goals & priorities" }),
        );
        await screen.findByRole("heading", { name: "Goals & priorities" });
        assert.equal(
          screen.queryByText("Goals & priorities views & tools"),
          null,
        );
        assert.ok(screen.getByRole("button", { name: "Increase retention" }));
        cleanup();
        window.history.replaceState({}, "", "/");
      },
    );
    await t.test(
      "an assigned goal is available through My work without Executive navigation",
      async () => {
        data.user.role = "OPERATIONS_MANAGER";
        data.user.center = "Operations";
        data.isBusinessOwner = false;
        data.records = data.records.filter((record) => record.id === "goal");
        data.approvals = [];
        data.notifications = [];
        render(createElement(App));
        await screen.findByRole("heading", { name: "Your day, in focus." });
        const nav = within(
          screen.getByRole("navigation", { name: "Main navigation" }),
        );
        assert.ok(!nav.queryByRole("button", { name: "Goals & priorities" }));
        fireEvent.click(nav.getByRole("button", { name: "My work" }));
        fireEvent.click(
          screen.getByRole("button", { name: "Increase retention · Goal" }),
        );
        const panel = await screen.findByRole("dialog", {
          name: "Goal progress",
        });
        assert.ok(
          within(panel).getByRole("button", { name: "Report progress" }),
        );
        assert.ok(!within(panel).queryByLabelText("Measurable target"));
        assert.ok(within(panel).getByText("Retain 90% of customers"));
        cleanup();
        window.history.replaceState({}, "", "/");
      },
    );
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
