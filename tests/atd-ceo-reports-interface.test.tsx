import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { JSDOM } from "jsdom";
import { parseCeoReport } from "../lib/atd-ceo-reports";
import { parseCeoDashboard } from "../lib/atd-ceo-contract";
import { dashboard, reportFixture, identity } from "./fixtures/atd-ceo/reports";

test("CEO views open native reports, paginate all collections, expose scope gaps and discard late restricted data", async () => {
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
    "getComputedStyle",
  ]) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const originalFetch = globalThis.fetch;
  const { render, screen, fireEvent, waitFor, cleanup } =
    await import("@testing-library/react");
  const { AtdCeoWorkspace, AtdCeoReport } =
    await import("../app/atd-ceo-workspace");
  let release: ((value: Response) => void) | undefined,
    deny = false;
  const calls: string[] = [];
  const fixture = (kind: string) => {
    const raw = reportFixture(kind);
    if (kind === "financial-report")
      raw.report.rows = Array.from({ length: 31 }, (_, i) => ({
        ...raw.report.rows[0],
        id: `row-${i}`,
        clientName: `Synthetic Client ${i}`,
      }));
    return parseCeoReport(raw, kind as "financial-report", identity);
  };
  globalThis.fetch = async (input, init) => {
    assert.equal(
      new Headers(init?.headers)
        .get("X-BizCore-Business")
        ?.startsWith("business"),
      true,
    );
    assert.equal(init?.cache, "no-store");
    const url = new URL(String(input), "https://bizcore.test");
    calls.push(url.pathname + url.search);
    if (deny)
      return Response.json(
        { error: "ATD denied the current grant" },
        { status: 403 },
      );
    if (url.pathname.endsWith("ceo-access"))
      return Response.json({
        role: "CEO",
        taxPreview: false,
        scopes: ["tax.ceo.read"],
        features: [
          {
            label: "Client and return workspace",
            scope: "tax.read",
            authorized: false,
            available: true,
            rolloutRequired: true,
          },
          {
            label: "Staff roster and team management",
            scope: "tax.team.manage",
            authorized: false,
            available: true,
            rolloutRequired: false,
          },
        ],
      });
    if (url.pathname.endsWith("ceo-dashboard"))
      return Response.json({
        ...parseCeoDashboard(dashboard, identity),
        sourceOrigin: "https://www.americastaxdr.com",
      });
    if (url.searchParams.get("year") === "2025")
      return new Promise<Response>((resolve) => {
        release = resolve;
      });
    return Response.json(fixture(url.searchParams.get("kind")!));
  };
  try {
    const view = render(
      createElement(AtdCeoWorkspace, {
        businessId: "business",
        onSetup: () => {},
      }),
    );
    await screen.findByText("Welcome, Demo CEO.", { exact: false });
    fireEvent.click(
      screen.getByRole("button", {
        name: "Tax Doctor Statistics",
      }),
    );
    await screen.findByText("doctor@example.test");
    assert(screen.getByText("$1,234.56"));
    fireEvent.click(screen.getByRole("button", { name: "Financial Reports" }));
    await screen.findByText("Synthetic Client 0");
    assert.equal(screen.queryByText("Synthetic Client 30"), null);
    fireEvent.click(screen.getByRole("button", { name: "Next records" }));
    assert(screen.getByText("Synthetic Client 30"));
    assert.equal(screen.queryByText("Synthetic Client 0"), null);
    assert(screen.getByText("Estimated date; deposit not confirmed"));
    assert(screen.getAllByText("Not recorded").length > 0);
    fireEvent.change(screen.getByLabelText("Business Year"), {
      target: { value: "2025" },
    });
    await waitFor(() => assert(release));
    assert.equal(screen.queryByText("Synthetic Client 30"), null);
    fireEvent.click(screen.getByRole("button", { name: "Connection access" }));
    await screen.findByText("tax.team.manage");
    assert(screen.getAllByText("Not authorized by current grant").length === 2);
    release!(Response.json(fixture("financial-report")));
    await waitFor(() =>
      assert.equal(screen.queryByText("Synthetic Client 0"), null),
    );
    view.unmount();
    const report = render(
      createElement(AtdCeoReport, {
        businessId: "business",
        kind: "financial-report",
      }),
    );
    await screen.findByText("Synthetic Client 0");
    deny = true;
    fireEvent.click(screen.getByRole("button", { name: "Refresh report" }));
    await screen.findByRole("alert");
    assert.equal(screen.queryByText("Synthetic Client 0"), null);
    report.rerender(
      createElement(AtdCeoReport, {
        businessId: "business-other",
        kind: "financial-report",
      }),
    );
    assert.equal(screen.queryByText("Synthetic Client 0"), null);
    assert(calls.some((c) => c.includes("kind=doctor-stats")));
  } finally {
    cleanup();
    // Let React finish scheduled cleanup before removing the JSDOM globals.
    await new Promise((resolve) => setTimeout(resolve, 0));
    globalThis.fetch = originalFetch;
    dom.window.close();
    for (const [key, value] of saved) {
      if (value) Object.defineProperty(globalThis, key, value);
      else delete (globalThis as unknown as Record<string, unknown>)[key];
    }
  }
});
