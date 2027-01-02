export type FunnelConfig = {
  headline: string;
  copy: string;
  cta: string;
  magnetUrl: string;
  tag: string;
  source: string;
  consent: string;
  phone: boolean;
  slots: string[];
  emails: { subject: string; body: string; delayDays: number }[];
};
export const defaultFunnel: FunnelConfig = {
  headline: "Get your free guide",
  copy: "Practical advice to help you take the next step.",
  cta: "Send me the guide",
  magnetUrl: "",
  tag: "Guide lead",
  source: "BizCore funnel",
  consent:
    "I agree to receive this resource and follow-up emails. I can unsubscribe at any time.",
  phone: false,
  slots: [],
  emails: [
    {
      subject: "Putting your guide into action",
      body: "Hi {{first_name}},\n\nWhat would you like help with? Book a consultation below.",
      delayDays: 1,
    },
    {
      subject: "Ready for your next step?",
      body: "Hi {{first_name}},\n\nChoose a consultation time when you are ready.",
      delayDays: 2,
    },
  ],
};
export function validateFunnel(
  value: unknown,
  publishing = true,
): FunnelConfig {
  const c = value as FunnelConfig;
  if (!c || typeof c !== "object") throw new Error("Add funnel settings");
  for (const key of [
    "headline",
    "copy",
    "cta",
    "tag",
    "source",
    "consent",
  ] as const)
    if (
      typeof c[key] !== "string" ||
      !c[key].trim() ||
      c[key].length > (key === "copy" ? 5000 : 500)
    )
      throw new Error(`Add a valid ${key}`);
  if (
    typeof c.magnetUrl !== "string" ||
    c.magnetUrl.length > 2000 ||
    ((publishing || c.magnetUrl !== "") &&
      (!URL.canParse(c.magnetUrl) ||
        new URL(c.magnetUrl).protocol !== "https:"))
  )
    throw new Error("Use an HTTPS lead magnet URL");
  if (
    typeof c.phone !== "boolean" ||
    !Array.isArray(c.slots) ||
    c.slots.length > 100 ||
    c.slots.some(
      (s) => typeof s !== "string" || !Number.isFinite(Date.parse(s)),
    ) ||
    new Set(c.slots.map((s) => new Date(s).toISOString())).size !==
      c.slots.length
  )
    throw new Error("Choose up to 100 distinct booking times");
  if (
    !Array.isArray(c.emails) ||
    c.emails.length > 20 ||
    c.emails.some(
      (e) =>
        !e ||
        typeof e.subject !== "string" ||
        !e.subject.trim() ||
        e.subject.length > 200 ||
        typeof e.body !== "string" ||
        !e.body.trim() ||
        e.body.length > 10000 ||
        !Number.isInteger(e.delayDays) ||
        e.delayDays < 1 ||
        e.delayDays > 365,
    )
  )
    throw new Error("Each email needs copy and a delay of 1–365 days");
  return {
    headline: c.headline,
    copy: c.copy,
    cta: c.cta,
    tag: c.tag,
    source: c.source,
    consent: c.consent,
    magnetUrl: c.magnetUrl,
    phone: c.phone,
    slots: c.slots.map((s) => new Date(s).toISOString()),
    emails: c.emails.map((e) => ({
      subject: e.subject,
      body: e.body,
      delayDays: e.delayDays,
    })),
  };
}
export function simulateFunnel(c: FunnelConfig, bookAfter: number | null) {
  let day = 0;
  return [
    "Lead captured → CRM contact and tag applied",
    "Lead magnet queued immediately",
    ...c.emails.map((e, i) => {
      day += e.delayDays;
      return bookAfter !== null && i >= bookAfter
        ? `Suppressed: ${e.subject} (booked)`
        : `Day ${day}: ${e.subject}`;
    }),
    bookAfter === null
      ? "No booking: sequence completes"
      : "Booking confirmed → pending nurture canceled",
  ];
}
