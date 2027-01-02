"use client";
import { useEffect, useState, type FormEvent } from "react";
import type { FunnelConfig } from "@/lib/funnel-policy";
export function PublicFunnelForm({
  id,
  config,
}: {
  id: string;
  config: FunnelConfig;
}) {
  const [result, setResult] = useState<{ message?: string; booking?: string }>(
      {},
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const f = new FormData(event.currentTarget);
    try {
      const r = await fetch(`/api/funnel-public/capture/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: f.get("name"),
          email: f.get("email"),
          phone: f.get("phone"),
          website: f.get("website"),
          consent: f.get("consent") === "on",
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      setResult(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (result.message)
    return (
      <div role="status">
        <p>{result.message}</p>
        {result.booking && (
          <a className="primary" href={result.booking}>
            Book a consultation
          </a>
        )}
      </div>
    );
  return (
    <form className="edit-form" onSubmit={submit}>
      <label className="field">
        Your name
        <input name="name" autoComplete="name" required maxLength={200} />
      </label>
      <label className="field">
        Email
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
        />
      </label>
      {config.phone && (
        <label className="field">
          Phone (optional)
          <input name="phone" autoComplete="tel" maxLength={50} />
        </label>
      )}
      <div hidden aria-hidden="true">
        <input name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <label>
        <input name="consent" type="checkbox" required /> {config.consent}
      </label>
      <button className="primary" disabled={busy}>
        {busy ? "Submitting…" : config.cta}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
export function BookingForm({
  token,
  slots,
  booked,
}: {
  token: string;
  slots: string[];
  booked?: string;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [done, setDone] = useState(booked ?? ""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  if (!ready) return <p>Loading available times…</p>;
  if (done)
    return (
      <p role="status">
        Your consultation is booked for {new Date(done).toLocaleString()}.
        Further funnel follow-ups have stopped.
      </p>
    );
  return (
    <form
      className="edit-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const slot = String(new FormData(e.currentTarget).get("slot"));
        setBusy(true);
        setError("");
        try {
          const r = await fetch(`/api/funnel-public/book/${token}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ slot }),
          });
          const b = await r.json();
          if (!r.ok) throw new Error(b.error);
          setDone(b.slot ?? slot);
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>Times are shown in your local timezone.</p>
      <label className="field">
        Consultation time
        <select
          aria-label="Consultation time"
          name="slot"
          required
          defaultValue=""
        >
          <option value="" disabled>
            Choose a time
          </option>
          {slots.map((s) => (
            <option key={s} value={s}>
              {new Date(s).toLocaleString()}
            </option>
          ))}
        </select>
      </label>
      {!slots.length && (
        <p>
          No consultation times are currently available. Please check again
          later.
        </p>
      )}
      <button className="primary" disabled={busy || !slots.length}>
        Confirm booking
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
