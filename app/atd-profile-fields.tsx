"use client";
import { useState } from "react";
import type { JsonValue } from "@/lib/atd-workspace";
import { row, str, rows, number } from "./atd-workbench-shared";
const labels: Record<string, string> = {
  ssn: "SSN",
  ein: "EIN",
  dob: "Date of birth",
  stateProvince: "State",
  postalCode: "ZIP or postal code",
  street1: "Street address",
  street2: "Address line 2",
  taxpayer: "Taxpayer",
  bank: "Bank details",
  id: "Reference",
};
export const fieldLabel = (key: string): string =>
  key.endsWith("Cents")
    ? fieldLabel(key.slice(0, -5)) + " (USD)"
    : (labels[key] ??
      key
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/_/g, " ")
        .replace(/^./, (v) => v.toUpperCase()));
function schemaFor(value: unknown, root: unknown): ReturnType<typeof row> {
  let s = row(value);
  if (typeof s.$ref === "string" && s.$ref.startsWith("#/")) {
    let selected: unknown = root;
    for (const key of s.$ref.slice(2).split("/")) selected = row(selected)[key];
    s = row(selected);
  }
  const variants = rows(s.anyOf ?? s.oneOf);
  return variants.find((v) => v.type !== "null") ?? s;
}
function initial(schema: unknown, root: unknown, key = ""): JsonValue {
  const s = schemaFor(schema, root);
  if (s.default !== undefined) return s.default;
  if (Array.isArray(s.enum)) return s.enum[0] ?? "";
  if (s.type === "object")
    return Object.fromEntries(
      Object.entries(row(s.properties)).map(([k, v]) => [
        k,
        k === "id" ? crypto.randomUUID() : initial(v, root, k),
      ]),
    );
  if (s.type === "array") return [];
  if (s.type === "boolean") return false;
  if (["number", "integer"].includes(str(s.type))) return null;
  return key === "id" ? crypto.randomUUID() : "";
}
export function ProfileFields({
  schema,
  value,
  onChange,
  label = "Tax profile",
  root = schema,
}: {
  schema: unknown;
  value: JsonValue;
  onChange: (v: JsonValue) => void;
  label?: string;
  root?: unknown;
}) {
  const s = schemaFor(schema, root),
    current = row(value),
    [show, setShow] = useState(false);
  const type = str(s.type) || typeof value;
  if (type === "object" || s.properties)
    return (
      <details className="panel padded">
        <summary>{label}</summary>
        {Object.entries(row(s.properties))
          .filter(([k]) => !/^id$|Id$|Ids$/.test(k))
          .map(([key, child]) => (
            <ProfileFields
              key={key}
              root={root}
              schema={child}
              value={current[key] ?? initial(child, root, key)}
              label={fieldLabel(key)}
              onChange={(v) => onChange({ ...current, [key]: v })}
            />
          ))}
      </details>
    );
  if (type === "array") {
    const list = Array.isArray(value) ? value : [];
    return (
      <details className="panel padded">
        <summary>
          {label} ({list.length})
        </summary>
        {list.map((item, index) => (
          <div key={str(row(item).id) || index}>
            <ProfileFields
              schema={s.items}
              root={root}
              value={item}
              label={`${label} ${index + 1}`}
              onChange={(v) =>
                onChange(list.map((old, i) => (i === index ? v : old)))
              }
            />
            <button
              type="button"
              onClick={() => onChange(list.filter((_, i) => i !== index))}
            >
              Remove {label.toLowerCase()} item
            </button>
          </div>
        ))}
        <button
          type="button"
          disabled={typeof s.maxItems === "number" && list.length >= s.maxItems}
          onClick={() => onChange([...list, initial(s.items, root)])}
        >
          Add {label.toLowerCase()} item
        </button>
      </details>
    );
  }
  const choices = Array.isArray(s.enum) ? s.enum : null;
  if (choices)
    return (
      <label className="field">
        {label}
        <select value={str(value)} onChange={(e) => onChange(e.target.value)}>
          {choices.map((choice, i) => (
            <option key={i} value={str(choice)}>
              {str(choice) || "Not recorded"}
            </option>
          ))}
        </select>
      </label>
    );
  if (type === "boolean")
    return (
      <label className="field">
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
        />
        {label}
      </label>
    );
  const monetary = label.endsWith("(USD)");
  const sensitive =
    /ssn|social security|routing|account number|tax identification|\bein\b/i.test(
      label,
    );
  return (
    <label className="field">
      {label}
      <input
        type={
          sensitive && !show
            ? "password"
            : ["number", "integer"].includes(type)
              ? "number"
              : "text"
        }
        value={
          monetary && typeof value === "number"
            ? value / 100
            : typeof value === "string" || typeof value === "number"
              ? value
              : ""
        }
        maxLength={typeof s.maxLength === "number" ? s.maxLength : 5000}
        min={
          typeof s.minimum === "number"
            ? s.minimum / (monetary ? 100 : 1)
            : undefined
        }
        max={
          typeof s.maximum === "number"
            ? s.maximum / (monetary ? 100 : 1)
            : undefined
        }
        step={monetary ? "0.01" : type === "integer" ? "1" : "any"}
        onChange={(e) =>
          onChange(
            ["number", "integer"].includes(type)
              ? e.target.value === ""
                ? null
                : monetary
                  ? Math.round(Number(e.target.value) * 100)
                  : Number(e.target.value)
              : e.target.value,
          )
        }
      />
      {sensitive && (
        <button type="button" onClick={() => setShow((v) => !v)}>
          {show ? "Hide" : "Reveal"} {label}
        </button>
      )}
    </label>
  );
}
export function ReadFields({
  value,
  label = "Details",
}: {
  value: unknown;
  label?: string;
}) {
  if (Array.isArray(value))
    return (
      <details>
        <summary>
          {label} ({value.length})
        </summary>
        {value.map((v, i) => (
          <ReadFields key={i} value={v} label={`${label} ${i + 1}`} />
        ))}
      </details>
    );
  if (value && typeof value === "object")
    return (
      <details>
        <summary>{label}</summary>
        <dl>
          {Object.entries(row(value)).map(([k, v]) =>
            typeof v === "object" && v !== null ? (
              <ReadFields key={k} value={v} label={fieldLabel(k)} />
            ) : (
              <div key={k}>
                <dt>{fieldLabel(k)}</dt>
                <dd>
                  {/ssn|routing|accountNumber/i.test(k) ? (
                    <details>
                      <summary>Reveal value</summary>
                      {str(v) || "Not recorded"}
                    </details>
                  ) : v === null || v === "" ? (
                    "Not recorded"
                  ) : typeof v === "boolean" ? (
                    v ? (
                      "Yes"
                    ) : (
                      "No"
                    )
                  ) : (
                    str(v)
                  )}
                </dd>
              </div>
            ),
          )}
        </dl>
      </details>
    );
  return (
    <p>
      {label}: {str(value) || "Not recorded"}
    </p>
  );
}
