"use client";
import { relatedFunction } from "@/lib/role-navigation";
/** Secondary tools only; primary functions belong exclusively in the sidebar. */
export function FunctionNavigation({
  center,
  current,
  pages,
  onNavigate,
}: {
  center: string;
  current: string;
  pages: string[];
  onNavigate: (page: string) => void;
}) {
  const group = relatedFunction(center, current, pages);
  if (!group || group.pages.length < 2) return null;
  return (
    <details className="function-tools" key={`${center}-${group.label}`}>
      <summary>{group.label} views & tools</summary>
      <div className="row">
        {group.pages.map((page) => (
          <button
            key={page}
            aria-current={page === current ? "page" : undefined}
            className={page === current ? "selected" : ""}
            onClick={() => onNavigate(page)}
          >
            {page}
          </button>
        ))}
      </div>
    </details>
  );
}
