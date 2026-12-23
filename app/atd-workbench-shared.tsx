"use client";
import { useState, type ReactNode } from "react";
import { drivePreviewUrl, creativeAsset } from "@/lib/creative-media";
import type { JsonValue } from "@/lib/atd-workspace";
export type Row = Record<string, JsonValue>;
export const row = (v: unknown): Row =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {};
export const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.map(row) : []);
export const str = (v: unknown) =>
  typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
export const number = (v: unknown) => (typeof v === "number" ? v : 0);
export const date = (v: unknown) =>
  typeof v === "string" && Number.isFinite(Date.parse(v))
    ? new Date(v).toLocaleString("en-US")
    : "Not recorded";
export type Field = {
  name: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "number"
    | "datetime-local"
    | "textarea"
    | "checkbox"
    | "file"
    | "select";
  required?: boolean;
  options?: { value: string; label: string }[];
  accept?: string;
  min?: number;
  max?: number;
  step?: string;
};
export function NativeForm({
  title,
  fields,
  initial = {},
  submit,
  disabled,
  onSubmit,
}: {
  title: string;
  fields: Field[];
  initial?: Record<string, unknown>;
  submit: string;
  disabled?: boolean;
  onSubmit: (f: FormData) => Promise<unknown>;
}) {
  const [error, setError] = useState("");
  return (
    <form
      className="edit-form"
      aria-label={title}
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        const f = new FormData(e.currentTarget);
        try {
          await onSubmit(f);
        } catch (error) {
          setError((error as Error).message);
        }
      }}
    >
      <h4>{title}</h4>
      {fields.map((f) => (
        <label className="field" key={f.name}>
          {f.type === "checkbox" ? (
            <>
              <input
                type="checkbox"
                name={f.name}
                defaultChecked={Boolean(initial[f.name])}
                disabled={disabled}
              />
              {f.label}
            </>
          ) : (
            <>
              {f.label}
              {f.type === "textarea" ? (
                <textarea
                  name={f.name}
                  required={f.required}
                  defaultValue={str(initial[f.name])}
                  maxLength={f.max ?? 5000}
                  disabled={disabled}
                />
              ) : f.type === "select" || f.options ? (
                <select
                  name={f.name}
                  required={f.required}
                  defaultValue={str(initial[f.name])}
                  disabled={disabled}
                >
                  {!f.required && <option value="">None</option>}
                  {f.options?.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  name={f.name}
                  type={f.type ?? "text"}
                  required={f.required}
                  defaultValue={
                    f.type === "file" ? undefined : str(initial[f.name])
                  }
                  disabled={disabled}
                  accept={f.accept}
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  maxLength={
                    f.type === "file" || f.type === "number"
                      ? undefined
                      : (f.max ?? 5000)
                  }
                />
              )}
            </>
          )}
        </label>
      ))}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={disabled}>
        {submit}
      </button>
    </form>
  );
}
export function DataTable({
  columns,
  items,
  empty = "No records available.",
}: {
  columns: { label: string; cell: (r: Row) => ReactNode }[];
  items: Row[];
  empty?: string;
}) {
  return items.length ? (
    <div className="atd-ceo-table">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.label}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((r, i) => (
            <tr key={str(r.id) || i}>
              {columns.map((c) => (
                <td key={c.label}>{c.cell(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p>{empty}</p>
  );
}
export function Pager({
  page,
  total,
  pageSize = 30,
  onPage,
}: {
  page: number;
  total: number;
  pageSize?: number;
  onPage: (p: number) => void;
}) {
  return total > pageSize ? (
    <div className="row">
      <button disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous page
      </button>
      <span>
        Page {page} of {Math.max(1, Math.ceil(total / pageSize))}
      </span>
      <button
        disabled={page * pageSize >= total}
        onClick={() => onPage(page + 1)}
      >
        Next page
      </button>
    </div>
  ) : null;
}
export function Media({
  url,
  title,
  kind,
  onProgress,
}: {
  url: unknown;
  title: string;
  kind?: string;
  onProgress?: (position: number, duration: number) => void;
}) {
  const asset = creativeAsset(url);
  if (!asset) return <p>The resource has no authorized preview URL.</p>;
  const u = new URL(asset);
  let frame = drivePreviewUrl(asset);
  if (["www.youtube.com", "youtube.com", "youtu.be"].includes(u.hostname)) {
    const id =
      u.hostname === "youtu.be" ? u.pathname.slice(1) : u.searchParams.get("v");
    if (id && /^[\w-]{11}$/.test(id))
      frame = `https://www.youtube-nocookie.com/embed/${id}`;
  }
  if (u.hostname === "docs.google.com") {
    const match = u.pathname.match(
      /^\/(presentation|document|spreadsheets)\/d\/([\w-]+)/,
    );
    if (match)
      frame = `https://docs.google.com/${match[1]}/d/${match[2]}/preview`;
  }
  const image = kind === "IMAGE" || /\.(png|jpe?g|webp)(?:$|\?)/i.test(asset);
  return (
    <div>
      <div className="atd-native-media">
        {frame ? (
          <iframe
            title={title}
            src={frame}
            loading="lazy"
            allowFullScreen
            referrerPolicy="no-referrer"
            sandbox="allow-scripts allow-same-origin allow-presentation"
          />
        ) : kind === "VIDEO" ? (
          <video
            controls
            src={asset}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (Number.isFinite(v.duration))
                onProgress?.(Math.floor(v.currentTime), Math.floor(v.duration));
            }}
          />
        ) : image ? (
          <img src={asset} alt={title} />
        ) : (
          <iframe
            title={title}
            src={asset}
            loading="lazy"
            referrerPolicy="no-referrer"
            sandbox=""
          />
        )}
      </div>
      <p>
        <a href={asset} target="_blank" rel="noreferrer">
          Open original resource ↗
        </a>
      </p>
    </div>
  );
}
export const values = (f: FormData) =>
  Object.fromEntries(
    [...f.entries()].filter(([, v]) => typeof v === "string"),
  ) as Record<string, string>;
export const localDate = (value: unknown) => {
  const d = new Date(str(value));
  if (!Number.isFinite(d.getTime())) return "";
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const utcDate = (v: FormDataEntryValue | null) => {
  const d = new Date(String(v ?? ""));
  if (!Number.isFinite(d.getTime()))
    throw Error("Choose a valid appointment date and time.");
  return d.toISOString();
};
