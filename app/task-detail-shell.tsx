"use client";
import { useEffect, useRef, type ReactNode, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
export type TaskPopupLayout = "modal" | "fullscreen" | "sidebar";
export function TaskDetailShell({
  layout,
  close,
  header,
  children,
  label = "Task details",
  className = "",
  initialFocus,
}: {
  layout: TaskPopupLayout;
  close: () => void;
  header: ReactNode;
  children: ReactNode;
  label?: string;
  className?: string;
  initialFocus?: string;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const trigger = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    if (layout !== "sidebar") document.body.style.overflow = "hidden";
    (initialFocus
      ? el.querySelector<HTMLElement>(initialFocus)
      : null
    )?.focus();
    if (!el.contains(document.activeElement)) el.focus();
    return () => {
      if (layout !== "sidebar") document.body.style.overflow = overflow;
      if (trigger?.isConnected) trigger.focus();
    };
  }, [layout, initialFocus]);
  function keydown(event: KeyboardEvent<HTMLElement>) {
    const el = panel.current;
    if (!el) return;
    // Ignore keys handled by nested dialogs/popovers and editors.
    if (
      event.defaultPrevented ||
      (event.target as Element).closest('[role="dialog"]') !== el
    )
      return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
    if (event.key !== "Tab" || layout === "sidebar") return;
    const items = [
      ...el!.querySelectorAll<HTMLElement>(
        'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]',
      ),
    ].filter(
      (item) =>
        !item.closest("[hidden], [inert]") && item.getClientRects().length > 0,
    );
    const first = items[0],
      last = items.at(-1);
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    if (
      event.shiftKey &&
      (document.activeElement === first || document.activeElement === el)
    ) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (document.activeElement === last || document.activeElement === el)
    ) {
      event.preventDefault();
      first.focus();
    }
  }
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className={`task-popup-layer tp-layout-${layout}`}
      onClick={(event) => {
        if (layout !== "sidebar" && event.target === event.currentTarget)
          close();
      }}
    >
      <section
        ref={panel}
        className={`task-popup ${className}`.trim()}
        role="dialog"
        aria-modal={layout !== "sidebar" ? true : undefined}
        aria-label={label}
        tabIndex={-1}
        onKeyDown={keydown}
      >
        {header}
        {children}
      </section>
    </div>,
    document.body,
  );
}
