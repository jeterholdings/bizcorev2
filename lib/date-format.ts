/** Presentation uses US dates; storage and transport retain ISO dates. */
export const dateTimeZone = "Africa/Lagos";
type DateValue = string | Date | null | undefined;
function parsed(value: DateValue) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(+date) ? null : date;
}
export function formatDate(value: DateValue, empty = "Not set"): string {
  const date = parsed(value);
  if (!date) return empty;
  return new Intl.DateTimeFormat("en-US", {
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
    timeZone:
      typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? "UTC"
        : dateTimeZone,
  }).format(date);
}
export function formatDateTime(value: DateValue, empty = "Not set"): string {
  const date = parsed(value);
  if (!date) return empty;
  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: dateTimeZone,
  }).format(date);
  return `${formatDate(value)} ${time}`;
}
export function formatMonth(value: DateValue, empty = "Not set"): string {
  const full =
    typeof value === "string" && /^\d{4}-\d{2}$/.test(value)
      ? `${value}-01`
      : value;
  const date = formatDate(full, "");
  return date ? `${date.slice(0, 2)}/${date.slice(-4)}` : empty;
}
/** Format ISO dates in displayed record values, without changing non-date text. */
export function formatDateText(value: unknown): string {
  return String(value ?? "")
    .replace(
      /\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?\b/g,
      (date) =>
        date.includes("T")
          ? formatDateTime(date, date)
          : formatDate(date, date),
    )
    .replace(
      /\b(\d{4})-(0[1-9]|1[0-2])\b(?!-\d)/g,
      (_, year, month) => `${month}/${year}`,
    );
}
function validDay(year: string, month: string, day: string) {
  if (!/^(?:[1-9]\d{3})$/.test(year)) return false;
  const value = `${year}-${month}-${day}`;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(+date) && date.toISOString().slice(0, 10) === value;
}
export function parseDateEntry(value: string, type = "date"): string | null {
  if (!value) return "";
  if (type === "month") {
    const match = /^(0[1-9]|1[0-2])\/(\d{4})$/.exec(value);
    return match && validDay(match[2], match[1], "01")
      ? `${match[2]}-${match[1]}`
      : null;
  }
  const match =
    /^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(
      value,
    );
  if (!match || !validDay(match[3], match[1], match[2])) return null;
  const day = `${match[3]}-${match[1]}-${match[2]}`;
  if (type !== "datetime-local") return match[4] === undefined ? day : null;
  if (
    match[4] === undefined ||
    Number(match[4]) > 23 ||
    Number(match[5]) > 59 ||
    Number(match[6] ?? 0) > 59
  )
    return null;
  return `${day}T${match[4]}:${match[5]}${match[6] ? `:${match[6]}` : ""}`;
}
/** A local date/time editor must not shift a wall-clock value into another zone. */
export function dateEntryText(value: string, type = "date"): string {
  if (!value) return "";
  if (type === "month" && /^\d{4}-\d{2}$/.test(value))
    return `${value.slice(5)}/${value.slice(0, 4)}`;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}(?::\d{2})?))?/.exec(
    value,
  );
  if (!match) return value;
  return `${match[2]}/${match[3]}/${match[1]}${type === "datetime-local" && match[4] ? ` ${match[4]}` : ""}`;
}
