import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import { createElement } from "react";
import { parseCeoDashboard } from "../lib/atd-ceo-contract";

test("CEO dashboard renders source metrics, ignores late years, uses return-year links, and clears denied data", async () => {
  const dom = new JSDOM("<html><body></body></html>", {
    url: "http://localhost",
  });
  const saved = new Map<string, PropertyDescriptor | undefined>();
  for (const key of [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "HTMLDialogElement",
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
  dom.window.HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  dom.window.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  const originalFetch = globalThis.fetch;
  const raw = JSON.parse(
    fs.readFileSync(
      new URL("./fixtures/atd-ceo/dashboard.json", import.meta.url),
      "utf8",
    ),
  );
  const view = {
    ...parseCeoDashboard(raw, {
      tenantId: raw.tenantId,
      businessId: raw.businessId,
      actorMappingId: raw.actorMappingId,
      membershipId: raw.actor.membershipId,
    }),
    sourceOrigin: "https://www.americastaxdr.com",
  };
  const { render, screen, fireEvent, waitFor, cleanup, within } =
    await import("@testing-library/react");
  const { AtdCeoDashboard } = await import("../app/atd-ceo-dashboard");
  let pending: ((response: Response) => void) | undefined,
    denied = false;
  globalThis.fetch = async (url, options) => {
    assert.equal(
      new Headers(options?.headers).get("X-BizCore-Business"),
      "local-business",
    );
    if (denied)
      return Response.json({ error: "CEO access revoked" }, { status: 403 });
    if (String(url).includes("year=2025"))
      return new Promise<Response>((resolve) => {
        pending = resolve;
      });
    return Response.json(view);
  };
  try {
    render(
      createElement(AtdCeoDashboard, {
        businessId: "local-business",
        onSetup: () => {},
      }),
    );
    await screen.findByText("YTD Earnings");
    assert.equal(
      screen.getByText("Returns Filed").nextElementSibling?.textContent,
      "3",
    );
    assert(screen.getByText("$2,400.00"));
    assert.equal(
      screen
        .getByRole("link", { name: "Example Client · 2025 ↗" })
        .getAttribute("href"),
      "https://www.americastaxdr.com/clients/client1?year=2025",
    );
    assert.equal(
      within(
        screen.getByRole("navigation", { name: "ATD CEO quick actions" }),
      ).getAllByRole("link").length,
      7,
    );
    fireEvent.click(screen.getByRole("button", { name: "View Breakdown" }));
    const dialog = screen.getByRole("dialog");
    assert(within(dialog).getByText("$0.00"));
    assert(within(dialog).getByText("$75.00"));
    fireEvent.click(screen.getByRole("button", { name: "Close breakdown" }));
    fireEvent.change(screen.getByLabelText("Business Year"), {
      target: { value: "2025" },
    });
    await waitFor(() => assert(pending));
    // A year picker must remain usable while an older year is in flight.
    // Return to 2026 through the refresh-independent selection control.
    fireEvent.change(screen.getByLabelText("Business Year"), {
      target: { value: "2026" },
    });
    await screen.findByText("YTD Earnings");
    pending!(
      Response.json({
        ...view,
        actorName: "STALE RESULT",
        financials: { ...view.financials, year: 2025 },
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(screen.queryByText(/STALE RESULT/), null);
    denied = true;
    fireEvent.click(
      screen.getByRole("button", { name: "Refresh CEO dashboard" }),
    );
    await screen.findByRole("alert");
    assert.equal(screen.queryByText("YTD Earnings"), null);
    assert.equal(screen.queryByText("$2,400.00"), null);
  } finally {
    cleanup();
    // Let React finish scheduled cleanup before removing the JSDOM globals.
    await new Promise((resolve) => setTimeout(resolve, 0));
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
