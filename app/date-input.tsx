"use client";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
} from "react";
import { CalendarDays } from "lucide-react";
import { dateEntryText, parseDateEntry } from "../lib/date-format";

type Props = InputHTMLAttributes<HTMLInputElement>;
/** Delegates ordinary inputs; date editors display US text and submit ISO values. */
export function DateInput(props: Props) {
  return ["date", "datetime-local", "month"].includes(props.type ?? "date") ? (
    <FormattedDateInput {...props} />
  ) : (
    <input {...props} />
  );
}
function FormattedDateInput({
  type = "date",
  value,
  defaultValue,
  name,
  onChange,
  min,
  max,
  placeholder,
  ...props
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(() =>
    dateEntryText(String(value ?? defaultValue ?? ""), type),
  );
  const iso = parseDateEntry(draft, type);
  const hint =
    type === "month"
      ? "MM/YYYY"
      : type === "datetime-local"
        ? "MM/DD/YYYY HH:mm"
        : "MM/DD/YYYY";
  const validate = (text: string) => {
    const parsed = parseDateEntry(text, type);
    if (text && parsed === null)
      return `Use ${hint} with a valid date${type === "datetime-local" ? " and 24-hour time" : ""}.`;
    if (parsed && typeof min === "string" && parsed < min)
      return `Choose ${dateEntryText(min, type)} or later.`;
    if (parsed && typeof max === "string" && parsed > max)
      return `Choose ${dateEntryText(max, type)} or earlier.`;
    return "";
  };
  useEffect(() => {
    if (value !== undefined) setDraft(dateEntryText(String(value), type));
  }, [value, type]);
  useEffect(() => {
    input.current?.setCustomValidity(validate(draft));
  }, [draft, min, max, type]);
  useEffect(() => {
    const element = input.current,
      form = element?.form;
    const reset = () =>
      setDraft(dateEntryText(String(value ?? defaultValue ?? ""), type));
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [value, defaultValue, type]);
  const change = (event: ChangeEvent<HTMLInputElement>) => {
    let next = dateEntryText(event.target.value, type);
    if (type !== "datetime-local" && /^[\d/]+$/.test(next)) {
      const digits = next.replaceAll("/", "");
      next =
        type === "month"
          ? digits.slice(0, 2) +
            (digits.length > 2 ? "/" + digits.slice(2) : "")
          : digits.slice(0, 2) +
            (digits.length > 2 ? "/" + digits.slice(2, 4) : "") +
            (digits.length > 4 ? "/" + digits.slice(4) : "");
    }
    setDraft(next);
    input.current?.setCustomValidity(validate(next));
    const parsed = parseDateEntry(next, type);
    if (parsed !== null) {
      const target = new Proxy(event.target, {
        get: (target, key) =>
          key === "value"
            ? parsed
            : key === "name"
              ? (name ?? "")
              : Reflect.get(target, key, target),
      });
      onChange?.({
        ...event,
        target,
        currentTarget: target,
      } as ChangeEvent<HTMLInputElement>);
    }
  };
  return (
    <span className="us-date-control">
      <input
        {...props}
        ref={input}
        type="text"
        value={draft}
        placeholder={placeholder ?? hint}
        inputMode={type === "datetime-local" ? "text" : "numeric"}
        data-date-format={hint}
        autoComplete={props.autoComplete ?? "off"}
        onChange={change}
      />
      {!props.readOnly && (
        <>
          <input
            ref={picker}
            className="date-picker-native"
            type={type}
            value={iso ?? ""}
            min={typeof min === "string" ? min : undefined}
            max={typeof max === "string" ? max : undefined}
            disabled={props.disabled}
            tabIndex={-1}
            aria-hidden="true"
            lang="en-US"
            onChange={change}
          />
          <button
            type="button"
            className="date-picker-button"
            disabled={props.disabled}
            aria-label={`Choose ${props["aria-label"] ?? name ?? "date"}`}
            onClick={() => {
              if (picker.current?.showPicker) picker.current.showPicker();
              else input.current?.focus();
            }}
          >
            <CalendarDays size={14} />
          </button>
        </>
      )}
      {name && (
        <input
          type="hidden"
          name={name}
          value={iso ?? ""}
          disabled={props.disabled}
          form={props.form}
        />
      )}
    </span>
  );
}
