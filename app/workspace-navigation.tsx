"use client";
import { useRef } from "react";
import { workspaceNavigation } from "@/lib/workspace-navigation";
export function WorkspaceNavigation({
  pages,
  current,
  center,
  onNavigate,
}: {
  pages: string[];
  current: string;
  center: string;
  onNavigate: (page: string) => void;
}) {
  const { groups, active } = workspaceNavigation(pages, current, center);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  if (!active) return null;
  return (
    <section className="workspace-navigation" aria-label="Workspace navigation">
      <div className="workspace-navigation-heading">
        <div>
          <span className="workspace-area-label">{active.label}</span>
          <p>Related views</p>
        </div>
        <label className="workspace-view-picker">
          <span>Go to workspace view</span>
          <select
            aria-label="Workspace view"
            value={current}
            onChange={(e) => onNavigate(e.target.value)}
          >
            {groups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.pages.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
      <div
        role="tablist"
        className="tabs workspace-tabs"
        aria-label={`${active.label} views`}
        onKeyDown={(e) => {
          const index = active.pages.indexOf(current);
          const next =
            e.key === "ArrowRight"
              ? (index + 1) % active.pages.length
              : e.key === "ArrowLeft"
                ? (index - 1 + active.pages.length) % active.pages.length
                : e.key === "Home"
                  ? 0
                  : e.key === "End"
                    ? active.pages.length - 1
                    : -1;
          if (next < 0) return;
          e.preventDefault();
          const target = active.pages[next];
          onNavigate(target);
          tabRefs.current.get(target)?.focus();
          tabRefs.current
            .get(target)
            ?.scrollIntoView({ block: "nearest", inline: "nearest" });
        }}
      >
        {active.pages.map((p) => (
          <button
            key={p}
            ref={(el) => {
              if (el) tabRefs.current.set(p, el);
              else tabRefs.current.delete(p);
            }}
            role="tab"
            aria-selected={p === current}
            tabIndex={p === current ? 0 : -1}
            className={p === current ? "active" : ""}
            onClick={() => onNavigate(p)}
          >
            {p}
          </button>
        ))}
      </div>
    </section>
  );
}
