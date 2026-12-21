"use client";
import { DateInput } from "./date-input";
import { Plus, X } from "lucide-react";
import type { FilterSet, FilterRule } from "../lib/task-customization";
export function FilterBuilder({
  value,
  onChange,
  fields,
}: {
  value: FilterSet;
  onChange: (value: FilterSet) => void;
  fields: {
    id: string;
    name: string;
    type?: string;
    options?: { id: string; name: string }[];
  }[];
}) {
  const operators: { id: FilterRule["operator"]; name: string }[] = [
    { id: "is", name: "is" },
    { id: "isNot", name: "is not" },
    { id: "contains", name: "contains" },
    { id: "notContains", name: "doesn't contain" },
    { id: "gt", name: "greater than" },
    { id: "lt", name: "less than" },
    { id: "before", name: "before" },
    { id: "after", name: "after" },
    { id: "isSet", name: "is set" },
    { id: "isEmpty", name: "is empty" },
  ];
  const update = (id: string, patch: Partial<FilterRule>) =>
    onChange({
      ...value,
      rules: value.rules.map((rule) =>
        rule.id === id ? { ...rule, ...patch } : rule,
      ),
    });
  return (
    <div className="filter-builder">
      <div className="filter-match">
        Match
        <select
          aria-label="Filter matching"
          value={value.match}
          onChange={(e) =>
            onChange({ ...value, match: e.target.value as FilterSet["match"] })
          }
        >
          <option value="all">all conditions</option>
          <option value="any">any condition</option>
        </select>
      </div>
      {value.rules.map((rule, index) => {
        const field = fields.find((field) => field.id === rule.field);
        return (
          <div className="filter-rule" key={rule.id}>
            <select
              aria-label={`Filter field ${index + 1}`}
              value={rule.field}
              onChange={(e) =>
                update(rule.id, { field: e.target.value, value: "" })
              }
            >
              {fields.map((field) => (
                <option key={field.id} value={field.id}>
                  {field.name}
                </option>
              ))}
            </select>
            <select
              aria-label={`Filter operator ${index + 1}`}
              value={rule.operator}
              onChange={(e) =>
                update(rule.id, {
                  operator: e.target.value as FilterRule["operator"],
                })
              }
            >
              {operators.map((op) => (
                <option key={op.id} value={op.id}>
                  {op.name}
                </option>
              ))}
            </select>
            {!["isSet", "isEmpty"].includes(rule.operator) &&
              (field?.options && ["is", "isNot"].includes(rule.operator) ? (
                <select
                  aria-label={`Filter value ${index + 1}`}
                  value={rule.value}
                  onChange={(e) => update(rule.id, { value: e.target.value })}
                >
                  <option value="">Choose…</option>
                  {field.options.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
              ) : (
                <DateInput
                  type={
                    field?.type === "date" ||
                    /(?:Date|On|At)$/.test(rule.field) ||
                    ["before", "after"].includes(rule.operator)
                      ? "date"
                      : "text"
                  }
                  aria-label={`Filter value ${index + 1}`}
                  value={rule.value}
                  placeholder={
                    field?.type === "date" ||
                    /(?:Date|On|At)$/.test(rule.field) ||
                    ["before", "after"].includes(rule.operator)
                      ? "MM/DD/YYYY"
                      : "Value"
                  }
                  onChange={(e) => update(rule.id, { value: e.target.value })}
                />
              ))}
            <button
              type="button"
              className="icon-button"
              aria-label={`Remove filter ${index + 1}`}
              onClick={() =>
                onChange({
                  ...value,
                  rules: value.rules.filter((item) => item.id !== rule.id),
                })
              }
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="text-button"
        disabled={value.rules.length >= 30}
        onClick={() =>
          onChange({
            ...value,
            rules: [
              ...value.rules,
              {
                id: crypto.randomUUID(),
                field: fields[0]?.id ?? "status",
                operator: "is",
                value: "",
              },
            ],
          })
        }
      >
        <Plus size={14} />
        Add condition
      </button>
    </div>
  );
}
