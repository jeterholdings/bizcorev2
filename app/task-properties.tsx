"use client";
import { DateInput } from "./date-input";
import { useState } from "react";
import {
  X,
  Plus,
  Settings2,
  Tag,
  Link2,
  CalendarDays,
  Star,
} from "lucide-react";
import type { Workspace, Task } from "../lib/types";
import { manages, isExecutive } from "../lib/config";
import {
  readTaskCustomization,
  fieldTypes,
  formulaValue,
  type CustomField,
  type FieldValue,
} from "../lib/task-customization";
import { SidePanel } from "./side-panel";
type Save = (
  action: string,
  body: unknown,
  message?: string,
) => Promise<unknown>;
export function CustomFieldInput({
  field,
  value,
  values = {},
  data,
  disabled,
  onChange,
}: {
  field: CustomField;
  value: FieldValue | undefined;
  values?: Record<string, FieldValue>;
  data: Workspace;
  disabled?: boolean;
  onChange: (value: FieldValue) => void;
}) {
  const common = { disabled, "aria-label": field.name };
  if (field.type === "formula")
    return (
      <output className="formula-output">
        {formulaValue(field.formula, values) ?? "—"}
      </output>
    );
  if (field.type === "checkbox")
    return (
      <input
        {...common}
        type="checkbox"
        checked={value === true}
        onChange={(e) => onChange(e.target.checked)}
      />
    );
  if (field.type === "progress")
    return (
      <div className="progress-field">
        <input
          {...common}
          type="range"
          min="0"
          max="100"
          value={Number(value ?? 0)}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <b>{Number(value ?? 0)}%</b>
      </div>
    );
  if (field.type === "rating")
    return (
      <div className="rating-field">
        {[1, 2, 3, 4, 5].map((rating) => (
          <button
            type="button"
            key={rating}
            disabled={disabled}
            aria-label={`${field.name} ${rating} stars`}
            onClick={() => onChange(rating === value ? 0 : rating)}
          >
            <Star
              size={17}
              fill={Number(value) >= rating ? "#d9a441" : "none"}
            />
          </button>
        ))}
      </div>
    );
  if (["dropdown", "labels", "people"].includes(field.type))
    return (
      <select
        {...common}
        multiple={field.type !== "dropdown"}
        value={
          field.type === "dropdown"
            ? String(value ?? "")
            : Array.isArray(value)
              ? value
              : []
        }
        onChange={(e) =>
          onChange(
            field.type === "dropdown"
              ? e.target.value
              : [...e.target.selectedOptions].map((option) => option.value),
          )
        }
      >
        {field.type === "dropdown" && <option value="">Not set</option>}
        {(field.type === "people"
          ? data.users
              .filter((user) => user.active)
              .map((user) => ({ id: user.id, name: user.name }))
          : field.options.map((name) => ({ id: name, name }))
        ).map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    );
  if (field.type === "longText")
    return (
      <textarea
        {...common}
        value={String(value ?? "")}
        maxLength={10000}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  return (
    <DateInput
      {...common}
      type={
        ["number", "currency"].includes(field.type)
          ? "number"
          : field.type === "date"
            ? "date"
            : field.type === "email"
              ? "email"
              : field.type === "url"
                ? "url"
                : field.type === "phone"
                  ? "tel"
                  : "text"
      }
      step="any"
      value={String(value ?? "")}
      onChange={(e) =>
        onChange(
          ["number", "currency"].includes(field.type)
            ? e.target.value === ""
              ? null
              : Number(e.target.value)
            : e.target.value,
        )
      }
    />
  );
}
export function TaskProperties({
  task,
  data,
  save,
  busy,
  openTask,
}: {
  task: Task;
  data: Workspace;
  save: Save;
  busy: boolean;
  openTask: (id: string) => void;
}) {
  const customization = readTaskCustomization(data.taskCustomization);
  const [values, setValues] = useState<Record<string, FieldValue>>(
      task.customFields ?? {},
    ),
    [requiresReview, setRequiresReview] = useState(
      task.requiresReview ?? false,
    ),
    [tags, setTags] = useState((task.tags ?? []).join(", ")),
    [type, setType] = useState(task.taskType ?? "Task"),
    [dependencies, setDependencies] = useState(task.dependencyIds ?? []),
    [startDate, setStartDate] = useState(task.startDate?.slice(0, 10) ?? ""),
    [manage, setManage] = useState(false);
  return (
    <section className="task-properties-section">
      <div className="row between">
        <h3>Properties</h3>
        {(isExecutive(data.user) ||
          data.user.role === "OPERATIONS_MANAGER") && (
          <button className="text-button" onClick={() => setManage(true)}>
            <Settings2 size={14} />
            Manage fields
          </button>
        )}
      </div>
      {manages(data.user) && (
        <label className="switch-row">
          <span>Requires CEO review</span>
          <input
            type="checkbox"
            checked={requiresReview}
            disabled={
              busy ||
              task.archived ||
              ["Done", "Cancelled"].includes(task.status) ||
              (task.status === "In review" && task.reviewerId !== data.user.id)
            }
            onChange={(event) => setRequiresReview(event.target.checked)}
          />
        </label>
      )}
      <div className="property-grid">
        <label>
          Task type
          <select
            aria-label="Task type"
            disabled={busy || task.archived}
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            {customization.types.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          <Tag size={13} />
          Tags
          <input
            aria-label="Task tags"
            placeholder="Add tags, separated by commas"
            disabled={busy || task.archived}
            value={tags}
            onChange={(e) => setTags(e.target.value)}
          />
        </label>
        {manages(data.user) && (
          <label>
            <CalendarDays size={13} />
            Start date
            <DateInput
              aria-label="Task start date"
              disabled={busy || task.archived}
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </label>
        )}
        {customization.fields.map((field) => (
          <label key={field.id}>
            {field.name}
            {field.required && <span className="required-mark">*</span>}
            <CustomFieldInput
              field={field}
              value={values[field.id]}
              values={values}
              data={data}
              disabled={busy || task.archived}
              onChange={(value) => setValues({ ...values, [field.id]: value })}
            />
            {field.description && <small>{field.description}</small>}
          </label>
        ))}
      </div>
      <details className="task-dependencies">
        <summary>
          <Link2 size={14} />
          Dependencies <span>{dependencies.length}</span>
        </summary>
        <label>
          Waiting on
          <select
            aria-label="Task dependencies"
            multiple
            disabled={busy || task.archived}
            value={dependencies}
            onChange={(e) =>
              setDependencies(
                [...e.target.selectedOptions].map((option) => option.value),
              )
            }
          >
            {data.tasks
              .filter((candidate) => candidate.id !== task.id)
              .map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.title}
                </option>
              ))}
          </select>
        </label>
        {dependencies.map((id) => (
          <button
            type="button"
            className="text-button"
            key={id}
            onClick={() => openTask(id)}
          >
            {data.tasks.find((candidate) => candidate.id === id)?.title ??
              "Restricted task"}{" "}
            ↗
          </button>
        ))}
      </details>
      {!task.archived && (
        <button
          disabled={busy}
          onClick={() =>
            save(
              "task-properties",
              {
                id: task.id,
                version: task.version,
                ...(manages(data.user) ? { requiresReview } : {}),
                customFields: values,
                tags: tags
                  .split(",")
                  .map((value) => value.trim())
                  .filter(Boolean),
                taskType: type,
                dependencyIds: dependencies,
                ...(manages(data.user) ? { startDate } : {}),
              },
              "Task properties saved",
            )
          }
        >
          Save properties
        </button>
      )}
      {manage && (
        <TaskFieldManager
          data={data}
          busy={busy}
          save={save}
          close={() => setManage(false)}
        />
      )}
    </section>
  );
}
export function TaskFieldManager({
  data,
  busy,
  save,
  close,
}: {
  data: Workspace;
  busy: boolean;
  save: Save;
  close: () => void;
}) {
  const [config, setConfig] = useState(
      readTaskCustomization(data.taskCustomization),
    ),
    [tab, setTab] = useState("Fields");
  const update = (id: string, patch: Partial<CustomField>) =>
    setConfig({
      ...config,
      fields: config.fields.map((field) =>
        field.id === id ? { ...field, ...patch } : field,
      ),
    });
  return (
    <SidePanel title="Task settings" close={close}>
      <div className="customization-drawer">
        <div className="segmented-control">
          {["Fields", "Task types"].map((value) => (
            <button
              key={value}
              aria-pressed={tab === value}
              onClick={() => setTab(value)}
            >
              {value}
            </button>
          ))}
        </div>
        {tab === "Fields" ? (
          <>
            <p className="drawer-hint">Build the properties your team needs.</p>
            <div className="field-type-library">
              {fieldTypes.map((type) => (
                <button
                  key={type}
                  disabled={config.fields.length >= 60}
                  onClick={() =>
                    setConfig({
                      ...config,
                      fields: [
                        ...config.fields,
                        {
                          id: `field_${crypto.randomUUID().replaceAll("-", "")}`,
                          name:
                            (
                              {
                                longText: "Long text",
                                progress: "Progress",
                                rating: "Rating",
                              } as Record<string, string>
                            )[type] ?? type[0].toUpperCase() + type.slice(1),
                          type,
                          options: ["Option 1", "Option 2"],
                          required: false,
                          formula: "",
                          color: "teal",
                          description: "",
                        },
                      ],
                    })
                  }
                >
                  <Plus size={13} />
                  {type}
                </button>
              ))}
            </div>
            {config.fields.map((field, index) => (
              <details
                className="field-definition"
                key={field.id}
                open={config.fields.length === 1}
              >
                <summary>
                  <span className={`field-type-dot ${field.color}`} />
                  {field.name}
                  <small>{field.type}</small>
                </summary>
                <label>
                  Field name
                  <input
                    aria-label={`Field name ${index + 1}`}
                    value={field.name}
                    maxLength={120}
                    onChange={(e) => update(field.id, { name: e.target.value })}
                  />
                </label>
                <label>
                  Description
                  <input
                    value={field.description}
                    maxLength={500}
                    onChange={(e) =>
                      update(field.id, { description: e.target.value })
                    }
                  />
                </label>
                <label>
                  Type
                  <select
                    aria-label={`Field type ${index + 1}`}
                    value={field.type}
                    onChange={(e) =>
                      update(field.id, {
                        type: e.target.value as CustomField["type"],
                      })
                    }
                  >
                    {fieldTypes.map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                  </select>
                </label>
                {["dropdown", "labels"].includes(field.type) && (
                  <label>
                    Options
                    <input
                      aria-label={`Field options ${index + 1}`}
                      value={field.options.join(", ")}
                      onChange={(e) =>
                        update(field.id, {
                          options: e.target.value
                            .split(",")
                            .map((value) => value.trim()),
                        })
                      }
                    />
                  </label>
                )}
                {field.type === "formula" && (
                  <>
                    <label>
                      Formula
                      <input
                        aria-label={`Field formula ${index + 1}`}
                        value={field.formula}
                        onChange={(e) =>
                          update(field.id, { formula: e.target.value })
                        }
                        placeholder="e.g. {{cost}} * 1.2"
                      />
                    </label>
                    <select
                      aria-label="Insert formula field"
                      value=""
                      onChange={(e) => {
                        if (e.target.value)
                          update(field.id, {
                            formula: field.formula + `{{${e.target.value}}}`,
                          });
                      }}
                    >
                      <option value="">Insert numeric field…</option>
                      {config.fields
                        .filter(
                          (candidate) =>
                            [
                              "number",
                              "currency",
                              "progress",
                              "rating",
                            ].includes(candidate.type) &&
                            candidate.id !== field.id,
                        )
                        .map((candidate) => (
                          <option key={candidate.id} value={candidate.id}>
                            {candidate.name}
                          </option>
                        ))}
                    </select>
                  </>
                )}
                <label className="inline-check">
                  <input
                    type="checkbox"
                    checked={field.required}
                    onChange={(e) =>
                      update(field.id, { required: e.target.checked })
                    }
                  />
                  Required before review
                </label>
                <div className="row">
                  <button
                    disabled={index === 0}
                    onClick={() => {
                      const fields = [...config.fields];
                      [fields[index - 1], fields[index]] = [
                        fields[index],
                        fields[index - 1],
                      ];
                      setConfig({ ...config, fields });
                    }}
                  >
                    Move up
                  </button>
                  <button
                    className="danger"
                    onClick={() =>
                      setConfig({
                        ...config,
                        fields: config.fields.filter(
                          (candidate) => candidate.id !== field.id,
                        ),
                      })
                    }
                  >
                    Remove field
                  </button>
                </div>
              </details>
            ))}
          </>
        ) : (
          <>
            <p className="drawer-hint">
              Name the kinds of work your team tracks.
            </p>
            {config.types.map((type, index) => (
              <div className="type-editor-row" key={index}>
                <input
                  aria-label={`Task type ${index + 1}`}
                  value={type}
                  maxLength={120}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      types: config.types.map((value, i) =>
                        i === index ? e.target.value : value,
                      ),
                    })
                  }
                />
                <button
                  className="icon-button"
                  aria-label={`Remove task type ${type}`}
                  onClick={() =>
                    setConfig({
                      ...config,
                      types: config.types.filter((_, i) => i !== index),
                    })
                  }
                >
                  <X size={14} />
                </button>
              </div>
            ))}
            <button
              onClick={() =>
                setConfig({ ...config, types: [...config.types, "New type"] })
              }
            >
              <Plus size={14} />
              Add task type
            </button>
          </>
        )}
        <div className="drawer-footer">
          <button onClick={close}>Cancel</button>
          <button
            className="primary"
            disabled={busy}
            onClick={async () => {
              if (
                await save(
                  "task-configuration",
                  { version: data.taskCustomizationVersion ?? 1, config },
                  "Task settings saved",
                )
              )
                close();
            }}
          >
            Save settings
          </button>
        </div>
      </div>
    </SidePanel>
  );
}
