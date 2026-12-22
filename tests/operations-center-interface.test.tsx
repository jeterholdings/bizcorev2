import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { JSDOM } from "jsdom";
import { operationsWorkspace } from "./fixtures/operations-workspace";
import { navigationDashboard } from "./fixtures/navigation-workspace";
test("Operations presents work, processes, and issues without duplicate modules", async (t) => {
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
  const data = operationsWorkspace(),
    writes: { path: string; body: Record<string, unknown> }[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (path, init) => {
    if (init?.method === "POST")
      writes.push({ path: String(path), body: JSON.parse(String(init.body)) });
    return new Response(
      JSON.stringify(
        String(path).endsWith("/workspace")
          ? data
          : String(path).endsWith("/dashboard")
            ? navigationDashboard
            : {},
      ),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
  const change = (
    root: Pick<typeof screen, "getByLabelText">,
    label: string,
    value: string,
  ) => fireEvent.change(root.getByLabelText(label), { target: { value } });
  async function start() {
    cleanup();
    render(createElement(App));
    await screen.findByRole("heading", { name: "Your day, in focus." });
    return within(screen.getByRole("navigation", { name: "Main navigation" }));
  }
  try {
    await t.test(
      "projects preserve existing initiatives and save milestones with prerequisites",
      async () => {
        const nav = await start();
        for (const name of ["Work & delivery", "Processes", "Issues & risks"])
          assert.ok(nav.getByRole("button", { name }));
        assert.ok(
          !nav.queryByRole("button", { name: "Projects & Initiatives" }),
        );
        fireEvent.click(nav.getByRole("button", { name: "Work & delivery" }));
        assert.ok(!screen.queryByText("Work & delivery views & tools"));
        fireEvent.click(screen.getByRole("button", { name: "Projects" }));
        assert.ok(
          screen.getByRole("heading", { name: "Launch the new service" }),
        );
        fireEvent.click(screen.getByRole("button", { name: "New project" }));
        const dialog = within(
          screen.getByRole("dialog", { name: "New project" }),
        );
        change(dialog, "Project title", "A new operating project");
        change(dialog, "Intended outcome", "Deliver a useful result");
        change(dialog, "Target date", "2027-03-31");
        fireEvent.click(dialog.getByRole("button", { name: "Add milestone" }));
        change(dialog, "Milestone 1 title", "Plan");
        fireEvent.click(dialog.getByRole("button", { name: "Add milestone" }));
        change(dialog, "Milestone 2 title", "Launch");
        const prerequisite = dialog.getByLabelText(
          "Milestone 2 prerequisite",
        ) as HTMLSelectElement;
        fireEvent.change(prerequisite, {
          target: { value: prerequisite.options[1].value },
        });
        assert.ok(
          (dialog.getByLabelText("Milestone 2 completed") as HTMLInputElement)
            .disabled,
        );
        fireEvent.submit(
          dialog.getByRole("button", { name: "Save changes" }).closest("form")!,
        );
        await waitFor(() => assert.ok(!screen.queryByRole("dialog")));
        const saved = writes.find((write) =>
          write.path.endsWith("/operations-records"),
        )!;
        const plan = JSON.parse(
          String((saved.body.fields as Record<string, unknown>).milestones),
        );
        assert.equal(plan[1].dependsOn, plan[0].id);
        assert.equal(saved.body.module, "Projects & Initiatives");
      },
    );
    await t.test(
      "starting a process uses the shared assignment form and source revision",
      async () => {
        const nav = await start();
        fireEvent.click(nav.getByRole("button", { name: "Processes" }));
        assert.ok(screen.getByText("Confirm the request"));
        fireEvent.click(
          screen.getByRole("button", { name: "Start work from process" }),
        );
        const dialog = within(
          screen.getByRole("dialog", { name: "Create task" }),
        );
        assert.equal(
          (dialog.getByLabelText("Task title") as HTMLInputElement).value,
          "Check a delivery",
        );
        fireEvent.submit(
          dialog.getByRole("button", { name: "Create task" }).closest("form")!,
        );
        await waitFor(() => assert.ok(!screen.queryByRole("dialog")));
        const saved = writes.findLast((write) =>
          write.path.endsWith("/tasks"),
        )!;
        assert.equal(saved.body.processId, "process");
        assert.equal(saved.body.processVersion, 1);
        assert.ok(saved.body.processRunKey);
      },
    );
    await t.test(
      "run checklists expose ordered steps in the existing assignment details",
      async () => {
        const nav = await start();
        fireEvent.click(nav.getByRole("button", { name: "Work & delivery" }));
        fireEvent.click(
          screen.getByRole("row", { name: "Open Run the delivery check" }),
        );
        const panel = within(
          screen.getByRole("dialog", { name: "Task details" }),
        );
        fireEvent.click(panel.getByRole("tab", { name: /^Process steps / }));
        assert.ok(
          panel.getByRole("heading", {
            name: "Process checklist · revision 1",
          }),
        );
        assert.ok(
          (
            panel.getByRole("button", {
              name: "Complete step 2",
            }) as HTMLButtonElement
          ).disabled,
        );
        change(
          panel,
          "Required evidence for Confirm the request",
          "Request verified",
        );
        fireEvent.click(panel.getByRole("button", { name: "Complete step 1" }));
        await waitFor(() =>
          assert.ok(
            writes.some(
              (write) =>
                write.path.endsWith("/process-check") &&
                write.body.stepId === "step-1" &&
                write.body.evidence === "Request verified",
            ),
          ),
        );
      },
    );
    await t.test(
      "an issue escalates through the shared decision request without changing the source",
      async () => {
        const nav = await start();
        fireEvent.click(nav.getByRole("button", { name: "Issues & risks" }));
        assert.ok(screen.getByRole("heading", { name: "Supplier delay" }));
        fireEvent.click(
          screen.getByRole("button", { name: "Request executive decision" }),
        );
        const panel = within(
          screen.getByRole("dialog", { name: "Request executive decision" }),
        );
        assert.equal(
          (panel.getByLabelText("Request type") as HTMLSelectElement).value,
          "Escalation",
        );
        fireEvent.submit(
          panel
            .getByRole("button", { name: "Submit request" })
            .closest("form")!,
        );
        await waitFor(() => assert.ok(!screen.queryByRole("dialog")));
        const request = writes.findLast((write) =>
          write.path.endsWith("/approvals"),
        )!;
        assert.equal(request.body.kind, "Escalation");
        assert.equal(request.body.recordId, "issue");
        assert.equal(
          data.records.find((record) => record.id === "issue")?.status,
          "Active",
        );
      },
    );
    await t.test(
      "customer service cases open the original case inside Work & delivery",
      async () => {
        const nav = await start();
        fireEvent.click(nav.getByRole("button", { name: "Work & delivery" }));
        fireEvent.click(screen.getByRole("button", { name: "Delivery" }));
        fireEvent.click(
          screen.getByRole("button", { name: "Open service case" }),
        );
        await screen.findByRole("heading", {
          name: "Support Example customer",
        });
        assert.ok(
          screen.getByRole("button", { name: "Back to Work & delivery" }),
        );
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
