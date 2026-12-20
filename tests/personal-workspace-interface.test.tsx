import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createElement } from "react";
import { navigationWorkspace } from "./fixtures/navigation-workspace";
import {
  emptyPersonalWorkspace,
  defaultDashboard,
} from "../lib/personal-workspace";

test("Personal dashboard setup saves card rules, charts, bookmarks, and sidebar choices; profile and mailbox controls work", async () => {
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
  const originalFetch = globalThis.fetch;
  const { render, screen, fireEvent, within, cleanup, waitFor } =
    await import("@testing-library/react");
  const { PersonalDashboard, personalSidebar } =
    await import("../app/personal-dashboard");
  const { PersonalProfile, ZohoMailbox } =
    await import("../app/personal-account");
  const data = navigationWorkspace("TEAM_MEMBER", "Technology");
  data.personalWorkspace = { version: 0, config: emptyPersonalWorkspace() };
  const writes: { action: string; body: Record<string, unknown> }[] = [];
  const save = async (action: string, body: unknown) => {
    writes.push({ action, body: body as Record<string, unknown> });
    return {};
  };
  const choices = [
    {
      id: "Technology|Releases & Deployments",
      label: "Releases",
      center: "Technology",
    },
    {
      id: "Technology|Infrastructure",
      label: "Infrastructure",
      center: "Technology",
    },
  ];
  try {
    render(
      createElement(PersonalDashboard, {
        data,
        center: "Technology",
        busy: false,
        save,
        sidebarChoices: choices,
        openRow: () => {},
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Start workspace setup" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Layout & appearance" }),
    );
    fireEvent.change(screen.getByLabelText("Dashboard title"), {
      target: { value: "My delivery hub" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit Open tasks" }));
    fireEvent.change(screen.getByLabelText("Card title"), {
      target: { value: "My release chart" },
    });
    fireEvent.change(screen.getByLabelText("Display as"), {
      target: { value: "bar" },
    });
    fireEvent.change(screen.getByLabelText("X axis / group by"), {
      target: { value: "assignee" },
    });
    fireEvent.change(screen.getByLabelText("Y axis / measure"), {
      target: { value: "hours" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Display" }),
    );
    fireEvent.change(screen.getByLabelText("Card width"), {
      target: { value: "full" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Done editing card" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Edit My quick links" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Add bookmark button" }),
    );
    fireEvent.change(screen.getByLabelText("Link title"), {
      target: { value: "Canva" },
    });
    fireEvent.change(screen.getByLabelText("Web address"), {
      target: { value: "https://canva.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Done editing card" }));
    fireEvent.click(screen.getByText("Customize sidebar"));
    fireEvent.click(screen.getByLabelText("Show Technology Infrastructure"));
    fireEvent.change(
      screen.getByLabelText("Sidebar label for Technology Releases"),
      { target: { value: "Ship work" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Move My quick links up" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save my workspace" }));
    const config = writes[0].body.config as ReturnType<
      typeof emptyPersonalWorkspace
    >;
    assert.equal(config.onboardingComplete, true);
    assert.equal(config.dashboards.Technology.title, "My delivery hub");
    assert.equal(config.dashboards.Technology.cards[0].view, "bar");
    assert.equal(config.dashboards.Technology.cards[0].width, "full");
    assert.equal(config.dashboards.Technology.cards[1].links[0].title, "Canva");
    assert.deepEqual(config.sidebar.hidden, ["Technology|Infrastructure"]);
    assert.deepEqual(
      personalSidebar(
        [
          { page: "Releases & Deployments", label: "Releases" },
          { page: "Infrastructure", label: "Infrastructure" },
        ],
        "Technology",
        config,
      ),
      [{ page: "Releases & Deployments", label: "Ship work" }],
    );
    cleanup();
    render(createElement(PersonalProfile, { data, save, busy: false }));
    fireEvent.change(screen.getByLabelText("Display name"), {
      target: { value: "Updated name" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save my profile" }));
    assert.equal(writes[1].action, "profile");
    assert.equal(writes[1].body.name, "Updated name");
    assert.equal(writes[1].body.role, undefined);
    cleanup();
    const requests: string[] = [];
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      requests.push(url);
      assert.equal(
        new Headers(init?.headers).get("X-BizCore-Business"),
        data.activeBusinessId,
      );
      if (url.includes("/status"))
        return Response.json({
          configured: true,
          connection: { email: "team@example.test" },
        });
      if (url.includes("/folders"))
        return Response.json({
          folders: [{ id: "1", name: "Inbox", type: "Inbox" }],
        });
      if (url.includes("/messages?"))
        return Response.json({
          messages: [
            {
              id: "2",
              folderId: "1",
              subject: "Release approved",
              from: "owner@example.test",
              summary: "Please ship it",
              receivedAt: "",
              unread: true,
            },
          ],
          page: 0,
          hasNext: false,
        });
      if (url.includes("/message?"))
        return Response.json({
          content:
            '<p>Approved</p><script>alert(1)</script><img src="https://example.test/tracker">',
        });
      if (url.endsWith("/disconnect"))
        return Response.json({ disconnected: true });
      throw new Error("Unexpected mailbox call");
    };
    render(createElement(ZohoMailbox, { data }));
    fireEvent.click(
      await screen.findByRole("button", { name: /Release approved/ }),
    );
    const frame = await screen.findByTitle("Email content");
    assert.equal(frame.getAttribute("sandbox"), "");
    assert.equal(frame.getAttribute("referrerpolicy"), "no-referrer");
    assert.ok(frame.getAttribute("srcdoc")?.includes("default-src 'none'"));
    fireEvent.click(screen.getByRole("button", { name: "Refresh mailbox" }));
    await waitFor(() =>
      assert.ok(
        requests.filter((url) => url.includes("/messages?")).length >= 2,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Disconnect Zoho" }));
    await screen.findByRole("button", { name: "Connect Zoho Mail" });
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
