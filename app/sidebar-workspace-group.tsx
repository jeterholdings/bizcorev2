"use client";
import { useEffect, useState, type ReactNode } from "react";
export function SidebarWorkspaceGroup({
  label,
  pages,
  current,
  renderPage,
}: {
  label: string;
  pages: string[];
  current: string;
  renderPage: (page: string) => ReactNode;
}) {
  const active = pages.includes(current),
    [open, setOpen] = useState(active);
  useEffect(() => {
    if (active) setOpen(true);
  }, [active, current]);
  if (!pages.length) return null;
  return (
    <details
      className="sidebar-workspace-group"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary
        className={
          active ? "sidebar-group-title selected" : "sidebar-group-title"
        }
      >
        {label}
      </summary>
      <div className="sidebar-crm-links">{pages.map(renderPage)}</div>
    </details>
  );
}
