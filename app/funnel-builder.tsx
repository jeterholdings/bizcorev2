"use client";
import { useCallback, useEffect, useState } from "react";
import {
  defaultFunnel,
  simulateFunnel,
  type FunnelConfig,
} from "@/lib/funnel-policy";
type Funnel = {
  id: string;
  name: string;
  version: number;
  draft: FunnelConfig;
  published: FunnelConfig | null;
  enrollments: {
    id: string;
    name: string;
    email: string;
    status: string;
    booking: { slot: string } | null;
    messages: {
      id: string;
      kind: string;
      subject: string;
      status: string;
      error: string;
      dueAt: string;
    }[];
  }[];
};
export function FunnelBuilder({ businessId }: { businessId: string }) {
  const [funnels, setFunnels] = useState<Funnel[]>([]),
    [selected, setSelected] = useState<Funnel>(),
    [name, setName] = useState("New lead magnet funnel"),
    [config, setConfig] = useState<FunnelConfig>(
      structuredClone(defaultFunnel),
    ),
    [tab, setTab] = useState("Build"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [configured, setConfigured] = useState(false),
    [loaded, setLoaded] = useState(false),
    [bookAfter, setBookAfter] = useState("1"),
    [slot, setSlot] = useState("");
  const api = useCallback(
    async (body?: unknown) => {
      const r = await fetch("/api/funnels", {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          "X-BizCore-Business": businessId,
        },
        ...(body ? { body: JSON.stringify(body) } : { cache: "no-store" }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error ?? "Unable to load funnels");
      return b;
    },
    [businessId],
  );
  const load = useCallback(async () => {
    const b = await api();
    setFunnels(b.funnels);
    setConfigured(b.configured);
    setLoaded(true);
    return b.funnels as Funnel[];
  }, [api]);
  useEffect(() => {
    let active = true;
    api()
      .then((b) => {
        if (active) {
          setFunnels(b.funnels);
          setConfigured(b.configured);
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [api]);
  function choose(f?: Funnel) {
    setSelected(f);
    setName(f?.name ?? "New lead magnet funnel");
    setConfig(structuredClone(f?.draft ?? defaultFunnel));
    setNotice("");
    setError("");
  }
  function field<K extends keyof FunnelConfig>(key: K, value: FunnelConfig[K]) {
    setConfig((c) => ({ ...c, [key]: value }));
  }
  async function save(action: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api({
        id: selected?.id,
        version: selected?.version,
        name,
        config,
        action,
      });
      const items = await load();
      choose(items.find((f) => f.id === (result.id ?? selected?.id)));
      setNotice(
        action === "publish"
          ? "Funnel published. Share the landing page link."
          : action === "pause"
            ? "Funnel paused. Pending emails canceled."
            : "Draft saved. The published version stays live until you publish again.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel padded funnel-builder">
      <div className="row between">
        <div>
          <h2>Funnels & automation</h2>
          <p>
            Capture leads, deliver resources, nurture, and book consultations in
            BizCore.
          </p>
        </div>
        <button onClick={() => choose()} disabled={busy}>
          New funnel
        </button>
      </div>
      <div className="toolbar">
        <label className="field">
          Funnel
          <select
            aria-label="Funnel"
            value={selected?.id ?? ""}
            onChange={(e) =>
              choose(funnels.find((f) => f.id === e.target.value))
            }
          >
            <option value="">New draft</option>
            {funnels.map((f) => (
              <option value={f.id} key={f.id}>
                {f.name} · {f.published ? "Live" : "Draft / paused"}
              </option>
            ))}
          </select>
        </label>
        <button disabled={busy || !loaded} onClick={() => void save("save")}>
          Save draft
        </button>
        <button
          className="primary"
          disabled={busy || !configured}
          onClick={() => void save("publish")}
        >
          Publish
        </button>
        {selected?.published && (
          <button disabled={busy} onClick={() => void save("pause")}>
            Pause funnel
          </button>
        )}
      </div>
      {!configured && (
        <p className="info">
          Configure the BizCore email sender before publishing. Drafts and
          synthetic tests are available.
        </p>
      )}
      {selected?.published && (
        <p>
          Landing page:{" "}
          <a href={`/funnels/${selected.id}`} target="_blank" rel="noreferrer">
            Open published page
          </a>
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="info">
          {notice}
        </p>
      )}
      <nav className="toolbar" aria-label="Funnel sections">
        {[
          "Build",
          "Landing & capture",
          "Email sequence",
          "Booking",
          "Test run",
          "Leads & delivery",
        ].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            className={tab === t ? "selected" : ""}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      {tab === "Build" && (
        <>
          <label className="field">
            Funnel name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={200}
            />
          </label>
          <ol className="funnel-flow">
            {[
              "Landing page → consented form submission",
              `CRM contact → tag: ${config.tag}`,
              `Immediate resource delivery → ${config.magnetUrl || "Choose a resource URL"}`,
              ...config.emails.map(
                (e, i) =>
                  `Wait ${e.delayDays} day(s) → email ${i + 1}: ${e.subject}`,
              ),
              "Consultation booking → cancel remaining nurture",
            ].map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          <p>
            Draft changes apply to new leads after publishing. Each enrolled
            lead keeps its original email sequence. Current published booking
            times apply to all leads.
          </p>
        </>
      )}
      {tab === "Landing & capture" && (
        <div className="funnel-columns">
          <div>
            {(
              [
                ["headline", "Headline"],
                ["copy", "Page copy"],
                ["cta", "Form button"],
                ["magnetUrl", "Lead magnet HTTPS URL"],
                ["tag", "CRM tag"],
                ["source", "CRM source"],
                ["consent", "Consent text"],
              ] as const
            ).map(([k, label]) => (
              <label className="field" key={k}>
                {label}
                {k === "copy" || k === "consent" ? (
                  <textarea
                    aria-label={label}
                    value={config[k]}
                    onChange={(e) => field(k, e.target.value)}
                  />
                ) : (
                  <input
                    aria-label={label}
                    value={config[k]}
                    onChange={(e) => field(k, e.target.value)}
                  />
                )}
              </label>
            ))}
            <label>
              <input
                type="checkbox"
                checked={config.phone}
                onChange={(e) => field("phone", e.target.checked)}
              />{" "}
              Capture phone (optional)
            </label>
            <p>
              Name, email, and explicit consent are required. Use a publicly
              accessible HTTPS file URL for the resource.
            </p>
          </div>
          <article className="panel padded">
            <small>Landing page preview</small>
            <h2>{config.headline}</h2>
            <p className="preserve">{config.copy}</p>
            <label className="field">
              Name
              <input disabled placeholder="Jordan Example" />
            </label>
            <label className="field">
              Email
              <input disabled placeholder="jordan@example.test" />
            </label>
            {config.phone && (
              <label className="field">
                Phone
                <input disabled />
              </label>
            )}
            <p>{config.consent}</p>
            <button className="primary" disabled>
              {config.cta}
            </button>
          </article>
        </div>
      )}
      {tab === "Email sequence" && (
        <>
          <p>
            Delays run after the preceding email. Resource delivery is
            immediate. Use {"{{first_name}}"} to personalize. Each nurture email
            includes a booking button and unsubscribe link.
          </p>
          {config.emails.map((email, i) => (
            <article className="panel padded" key={i}>
              <h3>Email {i + 1}</h3>
              <label className="field">
                Wait days
                <input
                  aria-label="Wait days"
                  type="number"
                  min="1"
                  max="365"
                  value={email.delayDays}
                  onChange={(e) =>
                    field(
                      "emails",
                      config.emails.map((x, j) =>
                        j === i
                          ? { ...x, delayDays: Number(e.target.value) }
                          : x,
                      ),
                    )
                  }
                />
              </label>
              <label className="field">
                Subject
                <input
                  aria-label="Subject"
                  value={email.subject}
                  onChange={(e) =>
                    field(
                      "emails",
                      config.emails.map((x, j) =>
                        j === i ? { ...x, subject: e.target.value } : x,
                      ),
                    )
                  }
                />
              </label>
              <label className="field">
                Body
                <textarea
                  aria-label="Body"
                  rows={5}
                  value={email.body}
                  onChange={(e) =>
                    field(
                      "emails",
                      config.emails.map((x, j) =>
                        j === i ? { ...x, body: e.target.value } : x,
                      ),
                    )
                  }
                />
              </label>
              <div className="row">
                <button
                  disabled={i === 0}
                  onClick={() => {
                    const next = [...config.emails];
                    [next[i - 1], next[i]] = [next[i], next[i - 1]];
                    field("emails", next);
                  }}
                >
                  Move up
                </button>
                <button
                  onClick={() =>
                    field(
                      "emails",
                      config.emails.filter((_, j) => j !== i),
                    )
                  }
                >
                  Remove
                </button>
              </div>
            </article>
          ))}
          <button
            disabled={config.emails.length >= 20}
            onClick={() =>
              field("emails", [
                ...config.emails,
                {
                  subject: "Your next step",
                  body: "Hi {{first_name}},\n\nBook a consultation below.",
                  delayDays: 1,
                },
              ])
            }
          >
            Add email
          </button>
        </>
      )}
      {tab === "Booking" && (
        <>
          <p>
            Add consultation start times you can attend. Each slot accepts one
            lead. Times are entered and displayed in your local timezone.
            Confirmed bookings notify the funnel owner and stop pending nurture
            emails.
          </p>
          <div className="row">
            <label className="field">
              Consultation time
              <input
                type="datetime-local"
                value={slot}
                onChange={(e) => setSlot(e.target.value)}
              />
            </label>
            <button
              disabled={!slot || !Number.isFinite(Date.parse(slot))}
              onClick={() => {
                const next = new Date(slot).toISOString();
                if (!config.slots.includes(next))
                  field("slots", [...config.slots, next].sort());
                setSlot("");
              }}
            >
              Add time
            </button>
          </div>
          {config.slots.map((s) => (
            <div className="row" key={s}>
              <span>{new Date(s).toLocaleString()}</span>
              <button
                onClick={() =>
                  field(
                    "slots",
                    config.slots.filter((x) => x !== s),
                  )
                }
              >
                Remove
              </button>
            </div>
          ))}
          <p>
            Bookings are recorded in BizCore. Add your meeting location or
            joining instructions to the email copy.
          </p>
        </>
      )}
      {tab === "Test run" && (
        <>
          <p>
            Synthetic simulation. No contacts are created and no emails are
            sent.
          </p>
          <label className="field">
            Simulated booking
            <select
              value={bookAfter}
              onChange={(e) => setBookAfter(e.target.value)}
            >
              <option value="none">No booking</option>
              {Array.from({ length: config.emails.length + 1 }, (_, i) => (
                <option key={i} value={i}>
                  After {i} nurture emails
                </option>
              ))}
            </select>
          </label>
          <ol>
            {simulateFunnel(
              config,
              bookAfter === "none" ? null : Number(bookAfter),
            ).map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </>
      )}
      {tab === "Leads & delivery" && (
        <>
          <button
            disabled={busy}
            onClick={async () => {
              try {
                const items = await load();
                setSelected(items.find((f) => f.id === selected?.id));
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Refresh delivery history
          </button>
          <p>
            {selected?.enrollments.length ?? 0} recent leads ·{" "}
            {selected?.enrollments.filter((e) => e.status === "Booked")
              .length ?? 0}{" "}
            booked
          </p>
          {selected?.enrollments.map((e) => (
            <article className="panel padded" key={e.id}>
              <h3>
                {e.name} · {e.email}
              </h3>
              <p>
                {e.status}
                {e.booking
                  ? ` · ${new Date(e.booking.slot).toLocaleString()}`
                  : ""}
              </p>
              <ul>
                {e.messages.map((m) => (
                  <li key={m.id}>
                    {m.kind}: {m.subject} · {m.status} ·{" "}
                    {new Date(m.dueAt).toLocaleString()} {m.error}
                  </li>
                ))}
              </ul>
            </article>
          ))}
          {!selected && <p>Save and select a funnel to view its leads.</p>}
        </>
      )}
    </section>
  );
}
