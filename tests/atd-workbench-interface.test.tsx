import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { JSDOM } from "jsdom";
import { nativeAtdDestination } from "../lib/atd-native-navigation";

test("native navigation preserves the source origin and maps ATD work into BizCore", () => {
  assert.deepEqual(nativeAtdDestination("/t/atd/staff-resources"), {
    feature: "resources",
  });
  assert.deepEqual(nativeAtdDestination("/t/atd/training"), {
    feature: "training",
  });
  assert.deepEqual(nativeAtdDestination("/t/atd/clients/intake"), {
    feature: "clients",
    target: "intake",
  });
  assert.equal(
    nativeAtdDestination("https://unrelated.test/clients/private"),
    null,
  );
  assert.equal(nativeAtdDestination("javascript:alert(1)"), null);
});
test("invitation intents run once, block ambiguous repeats and reconcile before another action", async () => {
  const dom = new JSDOM("<html><body></body></html>", {
    url: "https://bizcore.test",
  });
  const saved = new Map<string, PropertyDescriptor | undefined>();
  for (const key of [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "MutationObserver",
    "Event",
    "MouseEvent",
    "FormData",
    "File",
    "getComputedStyle",
  ]) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const before = globalThis.fetch;
  const { render, screen, fireEvent, waitFor, cleanup, act } =
    await import("@testing-library/react");
  const { AtdOperationsWorkbench } =
    await import("../app/atd-operations-workbench");
  let resolveCommand: ((response: Response) => void) | undefined;
  const commands: Record<string, unknown>[] = [];
  const identity = {
    tenantId: "tenant",
    businessId: "source-business",
    actorMappingId: "mapping",
    membershipId: "ceo",
    connectionRevision: 1,
  };
  globalThis.fetch = async (input, init) => {
    assert.equal(
      new Headers(init?.headers).get("X-BizCore-Business"),
      "local-business",
    );
    const url = new URL(String(input), "https://bizcore.test");
    if (url.pathname.endsWith("ceo-command")) {
      commands.push(JSON.parse(String(init?.body)));
      return new Promise((resolve) => {
        resolveCommand = resolve;
      });
    }
    if (url.pathname.endsWith("ceo-reconcile"))
      return Response.json({
        id: "receipt",
        status: "Confirmed",
        commandId: commands[0].commandId,
      });
    if (url.pathname.endsWith("ceo-receipts"))
      return Response.json({ rows: [] });
    return Response.json({
      resource: "ceo-client-invitations",
      identity,
      generatedAt: new Date().toISOString(),
      sourceOrigin: "https://www.americastaxdr.com",
      operations: ["ceo.client.invite"],
      data: { rows: [] },
    });
  };
  try {
    render(
      createElement(AtdOperationsWorkbench, {
        businessId: "local-business",
        initialFeature: "invitations",
        onSetup: () => {},
      }),
    );
    await screen.findByRole("button", { name: "Send client invitation" });
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Synthetic Client" },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "client@example.test" },
    });
    const button = screen.getByRole("button", {
      name: "Send client invitation",
    });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => assert.equal(commands.length, 1));
    assert.equal(commands[0].operation, "ceo.client.invite");
    assert.equal(commands[0].targetId, "tenant");
    assert.deepEqual(commands[0].identity, identity);
    resolveCommand!(
      Response.json({
        id: "receipt",
        status: "Needs review",
        commandId: commands[0].commandId,
      }),
    );
    await screen.findByRole("button", { name: "Check action outcome" });
    assert.equal(
      (
        screen.getByRole("button", {
          name: "Send client invitation",
        }) as HTMLButtonElement
      ).disabled,
      true,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Check action outcome" }),
    );
    await waitFor(() =>
      assert.equal(
        (
          screen.getByRole("button", {
            name: "Send client invitation",
          }) as HTMLButtonElement
        ).disabled,
        false,
      ),
    );
    assert.equal(commands.length, 1);
    cleanup();
    const allowedFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const response = await allowedFetch(input, init);
      const data = await response.json();
      return Response.json({ ...data, operations: [] });
    };
    render(
      createElement(AtdOperationsWorkbench, {
        businessId: "local-business",
        initialFeature: "invitations",
        onSetup: () => {},
      }),
    );
    await waitFor(() =>
      assert.equal(screen.getAllByText("No records available.").length, 2),
    );
    assert.equal(
      screen.queryByRole("button", { name: "Send client invitation" }),
      null,
    );
    cleanup();
    const previewCalls: string[] = [];
    globalThis.fetch = async (input) => {
      const url = new URL(String(input), "https://bizcore.test");
      previewCalls.push(url.search);
      return Response.json({
        identity,
        operations: ["ceo.client.invite"],
        data: {
          modules: ["Tax profiles", "Documents"],
          sections: [],
          clientSelectionRequired: url.searchParams.get("view") === "CLIENT",
        },
      });
    };
    const { AtdRolePreview } = await import("../app/atd-role-preview");
    render(createElement(AtdRolePreview, { businessId: "local-business" }));
    await screen.findByRole("heading", { name: "CEO workspace" });
    fireEvent.change(screen.getByLabelText("Preview role"), {
      target: { value: "TAX_DOCTOR" },
    });
    await screen.findByRole("heading", { name: "Tax Doctor workspace" });
    assert(previewCalls.some((path) => path.includes("view=TAX_DOCTOR")));
    assert.equal(
      screen.queryByRole("button", { name: /Save|Send|Create/ }),
      null,
    );
    cleanup();
    let draftCommand: any;
    const migrationData = {
      selectedClient: {
        id: "migration-client",
        name: "Synthetic migration client",
        draftRevision: 3,
        importDraft: {
          taxYear: "2025",
          status: "IRS_ACCEPTED",
          details: {},
          financials: {},
          additionalReturns: [
            { taxYear: "2024", status: "IRS_ACCEPTED", financials: {} },
          ],
          profilesByYear: {
            "2025": { taxpayer: { firstName: "Current-year profile" } },
            "2024": { taxpayer: { firstName: "Historical profile" } },
          },
          settlementsByYear: {
            "2024": {
              transactions: [],
              sourceReference: "Historical evidence",
            },
          },
          sectionReview: {},
        },
      },
      doctors: [],
      clients: [],
    };
    globalThis.fetch = async (input, init) => {
      if (String(input).includes("ceo-command")) {
        draftCommand = JSON.parse(String(init?.body));
        return Response.json({
          id: "draft-receipt",
          status: "Confirmed",
          commandId: draftCommand.commandId,
        });
      }
      return Response.json({
        identity,
        generatedAt: "2026-12-23T12:00:00Z",
        operations: ["ceo.migration.draft"],
        data: migrationData,
      });
    };
    const { MigrationReview } = await import("../app/atd-workbench-migration");
    render(
      createElement(MigrationReview, {
        businessId: "local-business",
        batchId: "batch",
      }),
    );
    const saveDraft = await screen.findByRole("button", {
      name: "Save migration draft",
    });
    await act(async () => {
      fireEvent.click(saveDraft);
    });
    await waitFor(() =>
      assert.equal(draftCommand?.operation, "ceo.migration.draft"),
    );
    assert.equal(
      draftCommand.input.draft.profilesByYear["2024"].taxpayer.firstName,
      "Historical profile",
    );
    assert.equal(
      draftCommand.input.draft.settlementsByYear["2024"].sourceReference,
      "Historical evidence",
    );
  } finally {
    await act(async () => {
      cleanup();
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    globalThis.fetch = before;
    dom.window.close();
    for (const [key, value] of saved) {
      if (value) Object.defineProperty(globalThis, key, value);
      else delete (globalThis as unknown as Record<string, unknown>)[key];
    }
  }
});
