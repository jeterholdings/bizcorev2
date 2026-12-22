"use client";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Bold, Italic, Link2, List, Eye, Pencil, Smile } from "lucide-react";

const emojiChoices = [
  ["😀", "Smile"],
  ["😊", "Happy"],
  ["😂", "Laugh"],
  ["🥳", "Celebrate"],
  ["😍", "Love it"],
  ["🤔", "Thinking"],
  ["😅", "Relieved"],
  ["😎", "Cool"],
  ["👍", "Thumbs up"],
  ["👎", "Thumbs down"],
  ["👏", "Applause"],
  ["🙌", "Hooray"],
  ["🙏", "Thank you"],
  ["💪", "Strong"],
  ["❤️", "Heart"],
  ["🎉", "Party"],
  ["🚀", "Launch"],
  ["🔥", "Fire"],
  ["✨", "Sparkles"],
  ["✅", "Done"],
  ["👀", "Looking"],
  ["💡", "Idea"],
  ["📌", "Pin"],
  ["⚠️", "Attention"],
] as const;

function inline(text: string): ReactNode[] {
  return text
    .split(
      /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g,
    )
    .map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**"))
        return <strong key={i}>{part.slice(2, -2)}</strong>;
      if (part.startsWith("*") && part.endsWith("*"))
        return <em key={i}>{part.slice(1, -1)}</em>;
      if (part.startsWith("`") && part.endsWith("`"))
        return <code key={i}>{part.slice(1, -1)}</code>;
      const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (link)
        return (
          <a key={i} href={link[2]} target="_blank" rel="noreferrer">
            {link[1]}
          </a>
        );
      return <Fragment key={i}>{part}</Fragment>;
    });
}
/** Small, text-compatible Markdown renderer. React escapes all unrecognized markup. */
export function TaskRichText({ text }: { text: string }) {
  return (
    <div className="tp-rich-text">
      {text.split("\n").map((line, i) => {
        const bullet = line.match(/^[-*] (.*)/),
          heading = line.match(/^#{1,3} (.*)/);
        if (bullet)
          return (
            <div className="tp-bullet" key={i}>
              <span aria-hidden="true">•</span>
              <span>{inline(bullet[1])}</span>
            </div>
          );
        if (heading)
          return (
            <p className="tp-text-heading" key={i}>
              {inline(heading[1])}
            </p>
          );
        if (line.startsWith("> "))
          return <blockquote key={i}>{inline(line.slice(2))}</blockquote>;
        return <p key={i}>{line ? inline(line) : <br />}</p>;
      })}
    </div>
  );
}
export function TaskTextEditor({
  label,
  value,
  onChange,
  preview = false,
  onPreview,
  maxLength = 5000,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  preview?: boolean;
  onPreview?: () => void;
  maxLength?: number;
}) {
  const input = useRef<HTMLTextAreaElement>(null),
    emojiMenu = useRef<HTMLDivElement>(null),
    emojiToggle = useRef<HTMLButtonElement>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  useEffect(() => {
    if (!showEmoji) return;
    const dismiss = (event: PointerEvent) => {
      if (!emojiMenu.current?.contains(event.target as Node))
        setShowEmoji(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [showEmoji]);
  function insertEmoji(emoji: string) {
    const el = input.current;
    if (!el) return;
    const start = el.selectionStart,
      end = el.selectionEnd;
    const next = value.slice(0, start) + emoji + value.slice(end);
    if (next.length > maxLength) return;
    onChange(next);
    setShowEmoji(false);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }
  function insert(before: string, after: string, placeholder: string) {
    const el = input.current;
    if (!el) return;
    const start = el.selectionStart,
      end = el.selectionEnd,
      chosen = value.slice(start, end) || placeholder;
    onChange(
      value.slice(0, start) + before + chosen + after + value.slice(end),
    );
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(
        start + before.length,
        start + before.length + chosen.length,
      );
    });
  }
  return (
    <div className="tp-text-editor">
      <div className="tp-format-bar" aria-label={`${label} formatting`}>
        <button
          type="button"
          title="Bold"
          disabled={preview}
          aria-label={`Bold in ${label}`}
          onClick={() => insert("**", "**", "bold text")}
        >
          <Bold size={14} />
        </button>
        <button
          type="button"
          title="Italic"
          disabled={preview}
          aria-label={`Italic in ${label}`}
          onClick={() => insert("*", "*", "italic text")}
        >
          <Italic size={14} />
        </button>
        <button
          type="button"
          title="Link"
          disabled={preview}
          aria-label={`Link in ${label}`}
          onClick={() => insert("[", "](https://example.com)", "link text")}
        >
          <Link2 size={14} />
        </button>
        <button
          type="button"
          title="Bullet list"
          disabled={preview}
          aria-label={`List in ${label}`}
          onClick={() => insert("\n- ", "", "List item")}
        >
          <List size={14} />
        </button>
        <div
          className="tp-emoji-anchor"
          ref={emojiMenu}
          onKeyDown={(event) => {
            if (event.key === "Escape" && showEmoji) {
              event.preventDefault();
              event.stopPropagation();
              setShowEmoji(false);
              emojiToggle.current?.focus();
            }
          }}
        >
          <button
            ref={emojiToggle}
            type="button"
            title="Add emoji"
            aria-label={`Add emoji to ${label}`}
            aria-expanded={showEmoji}
            disabled={preview}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setShowEmoji(!showEmoji)}
          >
            <Smile size={15} />
          </button>
          {showEmoji && !preview && (
            <div
              className="tp-emoji-picker"
              role="group"
              aria-label={`Emojis for ${label}`}
            >
              <span>Choose an emoji</span>
              <div>
                {emojiChoices.map(([emoji, name]) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={`${name} ${emoji}`}
                    title={name}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => insertEmoji(emoji)}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        {onPreview && (
          <button
            type="button"
            className="tp-preview-toggle"
            aria-label={`${preview ? "Edit" : "Preview"} ${label}`}
            onClick={onPreview}
          >
            {preview ? <Pencil size={14} /> : <Eye size={14} />}
            {preview ? "Edit" : "Preview"}
          </button>
        )}
      </div>
      {preview ? (
        <TaskRichText text={value || "Nothing to preview yet."} />
      ) : (
        <textarea
          ref={input}
          aria-label={label}
          value={value}
          maxLength={maxLength}
          rows={5}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}
