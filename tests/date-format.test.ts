import test from "node:test";
import assert from "node:assert/strict";
import {
  dateEntryText,
  parseDateEntry,
  formatDate,
  formatDateTime,
  formatMonth,
  formatDateText,
} from "../lib/date-format";
test("US date presentation is padded, timezone-stable, and leaves machine keys separate", () => {
  assert.equal(formatDate("2026-01-09"), "01/09/2026");
  assert.equal(formatDateTime("2026-12-31T23:30:00Z"), "01/01/2027 00:30");
  assert.equal(formatDate("2024-02-29"), "02/29/2024");
  assert.equal(formatMonth("2026-12"), "12/2026");
  assert.equal(formatDate(null, "No date"), "No date");
  assert.equal(formatDate("invalid"), "Not set");
  assert.equal(
    formatDateText("Due 2026-12-21 · period 2026-12"),
    "Due 12/21/2026 · period 12/2026",
  );
  assert.equal(formatDateText("2026-12-21T10:30:00.000Z"), "12/21/2026 11:30");
  assert.equal(parseDateEntry("03/04/2026"), "2026-03-04");
  assert.equal(parseDateEntry("02/29/2023"), null);
  assert.equal(parseDateEntry("13/01/2026"), null);
  assert.equal(parseDateEntry("04/31/2026"), null);
  assert.equal(
    parseDateEntry("12/21/2026 14:35", "datetime-local"),
    "2026-12-21T14:35",
  );
  assert.equal(parseDateEntry("12/21/2026 25:35", "datetime-local"), null);
  assert.equal(parseDateEntry("12/2026", "month"), "2026-12");
  assert.equal(
    dateEntryText("2026-12-21T14:35", "datetime-local"),
    "12/21/2026 14:35",
  );
  assert.equal(dateEntryText("2026-12-21"), "12/21/2026");
});
