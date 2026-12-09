export const today = () => new Date().toISOString().slice(0, 10);
const asDate = (value: string) => new Date(`${value}T00:00:00Z`);
const dateKey = (date: Date) => date.toISOString().slice(0, 10);

export function isDay(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(+asDate(value)) &&
    dateKey(asDate(value)) === value
  );
}

export function addDays(value: string, amount: number) {
  const date = asDate(value);
  date.setUTCDate(date.getUTCDate() + amount);
  return dateKey(date);
}

export function calendarDays(month: string) {
  if (!isDay(`${month}-01`)) return [];
  const first = asDate(`${month}-01`);
  const offset = (first.getUTCDay() + 6) % 7;
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return Array.from(
    { length: Math.ceil((offset + last) / 7) * 7 },
    (_, index) => {
      const date = addDays(`${month}-01`, index - offset);
      return { date, inMonth: date.startsWith(month) };
    },
  );
}

export const frequencies = [
  "Once",
  "Weekly",
  "Monthly by date",
  "Monthly by weekday",
] as const;

export type ScheduleEntry = {
  id: string;
  title: string;
  notes: string;
  startsOn: string;
  endsOn: string | null;
  frequency: string;
  preparationDays: number;
  version: number;
  archived: boolean;
};

export function scheduleOccurrences(
  series: ScheduleEntry[],
  start: string,
  end: string,
) {
  const occurrences: {
    id: string;
    title: string;
    day: string;
    eventDay: string;
    preparation: boolean;
    seriesId: string;
  }[] = [];
  for (const entry of series.filter((item) => !item.archived)) {
    const first = asDate(entry.startsOn);
    const stop = addDays(end, entry.preparationDays);
    for (
      let day = start > entry.startsOn ? start : entry.startsOn;
      day <= stop;
      day = addDays(day, 1)
    ) {
      if (entry.endsOn && day > entry.endsOn) break;
      const date = asDate(day);
      const matches =
        entry.frequency === "Once"
          ? day === entry.startsOn
          : entry.frequency === "Weekly"
            ? date.getUTCDay() === first.getUTCDay()
            : entry.frequency === "Monthly by date"
              ? date.getUTCDate() === first.getUTCDate()
              : date.getUTCDay() === first.getUTCDay() &&
                Math.floor((date.getUTCDate() - 1) / 7) ===
                  Math.floor((first.getUTCDate() - 1) / 7);
      if (!matches) continue;
      if (day <= end)
        occurrences.push({
          id: `${entry.id}/${day}`,
          title: entry.title,
          day,
          eventDay: day,
          preparation: false,
          seriesId: entry.id,
        });
      if (entry.preparationDays) {
        const preparation = addDays(day, -entry.preparationDays);
        if (preparation >= start && preparation <= end)
          occurrences.push({
            id: `${entry.id}/${day}/prep`,
            title: `Prepare: ${entry.title}`,
            day: preparation,
            eventDay: day,
            preparation: true,
            seriesId: entry.id,
          });
      }
    }
  }
  return occurrences.sort(
    (a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title),
  );
}

export function parseCalendar(source: string) {
  const input = source.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "");
  const blocks = [
    ...input.matchAll(/^BEGIN:VEVENT\n([\s\S]*?)^END:VEVENT\s*$/gm),
  ];
  if (!blocks.length || blocks.length > 100)
    throw new Error("Select a calendar file with one to 100 events");
  return blocks.map(([, event]) => {
    const lines = event.split("\n");
    const fields = new Map(
      lines.map((line) => {
        const separator = line.indexOf(":");
        return [
          line.slice(0, separator).split(";")[0].toUpperCase(),
          line.slice(separator + 1),
        ];
      }),
    );
    const title = (fields.get("SUMMARY") ?? "")
      .replace(/\\([,;\\])/g, "$1")
      .replace(/\\n/gi, " ")
      .trim();
    const uid = fields.get("UID") ?? "";
    const decodeDay = (raw = "") =>
      `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
    const startsOn = decodeDay(fields.get("DTSTART"));
    if (
      !title ||
      title.length > 200 ||
      !isDay(startsOn) ||
      !uid ||
      uid.length > 500
    )
      throw new Error("Each event needs a valid name, date, and calendar ID");
    const rule = fields.get("RRULE");
    const parts = new Map(
      (rule ?? "")
        .split(";")
        .filter(Boolean)
        .map((part) => {
          const [key, value] = part.split("=");
          return [key, value];
        }),
    );
    const endsOn = parts.has("UNTIL") ? decodeDay(parts.get("UNTIL")) : null;
    if (endsOn && !isDay(endsOn))
      throw new Error("The calendar recurrence end is invalid");
    const frequency = parts.get("FREQ");
    const byDay = parts.get("BYDAY");
    const byMonthDay = parts.get("BYMONTHDAY");
    const captured = asDate(startsOn);
    const namedDay = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][
      captured.getUTCDay()
    ];
    const nthDay = `${Math.ceil(captured.getUTCDate() / 7)}${namedDay}`;
    if (
      fields.has("EXDATE") ||
      fields.has("RDATE") ||
      fields.has("RECURRENCE-ID") ||
      [...parts.keys()].some(
        (key) =>
          ![
            "FREQ",
            "UNTIL",
            "BYDAY",
            "BYMONTHDAY",
            "INTERVAL",
            "WKST",
          ].includes(key),
      ) ||
      (parts.has("INTERVAL") && parts.get("INTERVAL") !== "1") ||
      (rule && frequency !== "WEEKLY" && frequency !== "MONTHLY") ||
      (frequency === "WEEKLY" &&
        ((byDay && byDay !== namedDay) || byMonthDay)) ||
      (frequency === "MONTHLY" &&
        ((byDay && byDay !== nthDay) ||
          (byMonthDay &&
            (byDay || byMonthDay !== String(captured.getUTCDate())))))
    )
      throw new Error(
        `Unsupported calendar recurrence for ${title}. Add it as a series in BizCore.`,
      );
    return {
      title,
      uid,
      startsOn,
      endsOn,
      frequency: rule
        ? frequency === "WEEKLY"
          ? "Weekly"
          : byDay
            ? "Monthly by weekday"
            : "Monthly by date"
        : "Once",
    };
  });
}
