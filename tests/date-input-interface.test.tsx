import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createElement, useState } from "react";
test("US date editors validate real dates, bounds, resets and preserve ISO form payloads", async () => {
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
  const { render, screen, fireEvent, cleanup, act } =
    await import("@testing-library/react");
  const { DateInput } = await import("../app/date-input");
  const writes: string[] = [];
  function Editor() {
    const [date, setDate] = useState("2026-12-21");
    return createElement(
      "form",
      { "aria-label": "Date form" },
      createElement(
        "label",
        null,
        "Due date",
        createElement(DateInput, {
          type: "date",
          name: "dueDate",
          value: date,
          required: true,
          min: "2026-01-01",
          max: "2026-12-31",
          onChange: (event) => {
            writes.push(event.target.value);
            setDate(event.target.value);
          },
        }),
      ),
      createElement(
        "label",
        null,
        "Meeting",
        createElement(DateInput, {
          type: "datetime-local",
          name: "meeting",
          defaultValue: "2026-12-21T14:30",
        }),
      ),
      createElement(
        "label",
        null,
        "Period",
        createElement(DateInput, {
          type: "month",
          name: "period",
          defaultValue: "2026-12",
        }),
      ),
      createElement(
        "label",
        null,
        "Optional",
        createElement(DateInput, { type: "date", name: "optional" }),
      ),
      createElement("button", { type: "reset" }, "Reset"),
    );
  }
  try {
    render(createElement(Editor));
    const date = screen.getByLabelText("Due date") as HTMLInputElement;
    const form = screen.getByRole("form") as HTMLFormElement;
    const payload = () => new FormData(form);
    assert.equal(date.value, "12/21/2026");
    assert.equal(payload().get("dueDate"), "2026-12-21");
    fireEvent.change(date, { target: { value: "02/29/2026" } });
    assert.equal(form.checkValidity(), false);
    assert.equal(payload().get("dueDate"), "");
    assert.equal(writes.length, 0);
    fireEvent.change(date, { target: { value: "03/04/2026" } });
    assert.equal(form.checkValidity(), true);
    assert.equal(payload().get("dueDate"), "2026-03-04");
    assert.deepEqual(writes, ["2026-03-04"]);
    fireEvent.change(date, { target: { value: "12242026" } });
    assert.equal(date.value, "12/24/2026");
    assert.equal(payload().get("dueDate"), "2026-12-24");
    assert.ok(screen.getByRole("button", { name: "Choose dueDate" }));
    fireEvent.change(date, { target: { value: "01/01/2027" } });
    assert.match(date.validationMessage, /12\/31\/2026/);
    fireEvent.change(date, { target: { value: "" } });
    assert.equal(form.checkValidity(), false);
    fireEvent.change(date, { target: { value: "12/25/2026" } });
    const meeting = screen.getByLabelText("Meeting") as HTMLInputElement;
    assert.equal(meeting.value, "12/21/2026 14:30");
    fireEvent.change(meeting, { target: { value: "12/22/2026 09:15" } });
    assert.equal(payload().get("meeting"), "2026-12-22T09:15");
    fireEvent.change(screen.getByLabelText("Period"), {
      target: { value: "01/2027" },
    });
    assert.equal(payload().get("period"), "2027-01");
    fireEvent.change(screen.getByLabelText("Optional"), {
      target: { value: "12/24/2026" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    });
    assert.equal(payload().get("optional"), "");
    assert.equal(payload().get("meeting"), "2026-12-21T14:30");
  } finally {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
