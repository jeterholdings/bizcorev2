"use client";
import { useState } from "react";
import type { Workspace } from "../lib/types";
import { financeAccess, availableCenters } from "../lib/config";
import {
  defaultDashboard,
  emptyPersonalWorkspace,
  newCard,
  cardRows,
  chartGroups,
  type DashboardCard,
  type PersonalWorkspace,
  type CardRow,
} from "../lib/personal-workspace";
type Save = (
  action: string,
  body: unknown,
  message?: string,
) => Promise<unknown>;
export type SidebarChoice = { id: string; label: string; center: string };
export function personalSidebar<T extends { page: string; label: string }>(
  links: T[],
  center: string,
  config?: PersonalWorkspace,
) {
  const sidebar = config?.sidebar;
  if (!sidebar) return links;
  const rank = (page: string) => {
    const index = sidebar.order.indexOf(`${center}|${page}`);
    return index < 0 ? 10000 : index;
  };
  return links
    .filter((link) => !sidebar.hidden.includes(`${center}|${link.page}`))
    .map((link) => ({
      ...link,
      label: sidebar.labels[`${center}|${link.page}`] || link.label,
    }))
    .sort((a, b) => rank(a.page) - rank(b.page));
}
export function PersonalDashboard({
  data,
  center,
  save,
  busy,
  sidebarChoices,
  openRow,
}: {
  data: Workspace;
  center: string;
  save: Save;
  busy: boolean;
  sidebarChoices: SidebarChoice[];
  openRow: (row: CardRow) => void;
}) {
  const saved = data.personalWorkspace?.config ?? emptyPersonalWorkspace();
  const [config, setConfig] = useState<PersonalWorkspace>(saved);
  const [editing, setEditing] = useState(false),
    [cardId, setCardId] = useState<string | null>(null),
    [dragged, setDragged] = useState<string | null>(null);
  const dashboard = config.dashboards[center] ?? defaultDashboard(center);
  const card = dashboard.cards.find((entry) => entry.id === cardId);
  const setDashboard = (value: typeof dashboard) =>
    setConfig({
      ...config,
      dashboards: { ...config.dashboards, [center]: value },
    });
  const updateCard = (value: DashboardCard) =>
    setDashboard({
      ...dashboard,
      cards: dashboard.cards.map((entry) =>
        entry.id === value.id ? value : entry,
      ),
    });
  const move = (id: string, target: number) => {
    const cards = [...dashboard.cards],
      index = cards.findIndex((entry) => entry.id === id);
    if (index < 0 || target < 0 || target >= cards.length) return;
    const [moved] = cards.splice(index, 1);
    cards.splice(target, 0, moved);
    setDashboard({ ...dashboard, cards });
  };
  const personName = (id: string) =>
    data.users.find((user) => user.id === id)?.name ?? "Former member";
  const sidebarDisplay = [...sidebarChoices].sort((a, b) => {
    const rank = (id: string) => {
      const index = config.sidebar.order.indexOf(id);
      return index < 0 ? 10000 : index;
    };
    return rank(a.id) - rank(b.id);
  });
  const visibleSources: DashboardCard["source"][] = [
    "tasks",
    "content",
    "approvals",
    "bookmarks",
    "text",
    ...(financeAccess(data.user) ? ["commissions" as const] : []),
  ];
  const persist = async () => {
    if (
      await save(
        "personal-workspace",
        {
          version: data.personalWorkspace?.version ?? 0,
          config: {
            ...config,
            onboardingComplete: true,
            dashboards: { ...config.dashboards, [center]: dashboard },
          },
        },
        "Your workspace layout was saved",
      )
    ) {
      setEditing(false);
      setCardId(null);
    }
  };
  return (
    <section
      className="personal-dashboard"
      aria-label={`${center} personal dashboard`}
    >
      <div className="personal-dashboard-heading">
        <div>
          <h2>{dashboard.title}</h2>
          <p>Your view of the work, decisions, and links you use every day.</p>
        </div>
        <button
          onClick={() => {
            setConfig(saved);
            setEditing(!editing);
            setCardId(null);
          }}
        >
          {editing ? "Cancel customization" : "Customize my dashboard"}
        </button>
      </div>
      {!saved.onboardingComplete && !editing && data.personalWorkspace && (
        <div className="setup-banner">
          <div>
            <b>Set up your workspace</b>
            <p>
              Choose your cards, quick links, and sidebar. You can change these
              anytime.
            </p>
          </div>
          <button onClick={() => setEditing(true)}>
            Start workspace setup
          </button>
        </div>
      )}
      {editing && (
        <section className="panel padded dashboard-editor">
          <h3>Make this dashboard yours</h3>
          <label>
            Dashboard title
            <input
              value={dashboard.title}
              maxLength={120}
              onChange={(event) =>
                setDashboard({ ...dashboard, title: event.target.value })
              }
            />
          </label>
          <div className="row">
            {visibleSources.map((source) => (
              <button
                type="button"
                key={source}
                disabled={busy || dashboard.cards.length >= 24}
                onClick={() => {
                  const created = newCard(source, crypto.randomUUID());
                  setDashboard({
                    ...dashboard,
                    cards: [...dashboard.cards, created],
                  });
                  setCardId(created.id);
                }}
              >
                Add {source === "text" ? "notes / section" : source} card
              </button>
            ))}
          </div>
          <p>
            Drag cards to reorder, or use Move up and Move down. Choose a card’s
            Edit button to change its data and display.
          </p>
          <details>
            <summary>Customize sidebar</summary>
            <p>
              These preferences affect your navigation only. Settings, Home, and
              shared tools remain available.
            </p>
            {sidebarDisplay.map((choice, index) => (
              <div className="personal-sidebar-choice" key={choice.id}>
                <input
                  type="checkbox"
                  aria-label={`Show ${choice.center} ${choice.label}`}
                  checked={!config.sidebar.hidden.includes(choice.id)}
                  onChange={(event) =>
                    setConfig({
                      ...config,
                      sidebar: {
                        ...config.sidebar,
                        hidden: event.target.checked
                          ? config.sidebar.hidden.filter(
                              (id) => id !== choice.id,
                            )
                          : [...config.sidebar.hidden, choice.id],
                      },
                    })
                  }
                />
                <span>{choice.center}</span>
                <input
                  aria-label={`Sidebar label for ${choice.center} ${choice.label}`}
                  maxLength={120}
                  value={config.sidebar.labels[choice.id] ?? choice.label}
                  onChange={(event) =>
                    setConfig({
                      ...config,
                      sidebar: {
                        ...config.sidebar,
                        labels: {
                          ...config.sidebar.labels,
                          [choice.id]: event.target.value,
                        },
                      },
                    })
                  }
                />
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => {
                    const order = [
                      ...new Set([
                        ...config.sidebar.order,
                        ...sidebarChoices.map((item) => item.id),
                      ]),
                    ];
                    const position = order.indexOf(choice.id);
                    if (position > 0)
                      [order[position - 1], order[position]] = [
                        order[position],
                        order[position - 1],
                      ];
                    setConfig({
                      ...config,
                      sidebar: { ...config.sidebar, order },
                    });
                  }}
                >
                  Move earlier
                </button>
              </div>
            ))}
            {!!config.sidebar.order.length && (
              <p>
                Saved order:{" "}
                {config.sidebar.order
                  .map(
                    (id) =>
                      config.sidebar.labels[id] ||
                      sidebarChoices.find((choice) => choice.id === id)?.label,
                  )
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </details>
          <button className="primary" disabled={busy} onClick={persist}>
            Save my workspace
          </button>
        </section>
      )}
      {editing && card && (
        <CardEditor
          key={card.id}
          card={card}
          data={data}
          update={updateCard}
          close={() => setCardId(null)}
        />
      )}
      <div className="personal-card-grid">
        {dashboard.cards
          .filter(
            (entry) =>
              entry.source !== "commissions" || financeAccess(data.user),
          )
          .map((entry, index) => {
            const rows = cardRows(data, entry, center);
            return (
              <section
                key={entry.id}
                className={`panel padded personal-card ${entry.width}`}
                draggable={editing}
                onDragStart={() => setDragged(entry.id)}
                onDragOver={(event) => editing && event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  if (editing && dragged) move(dragged, index);
                  setDragged(null);
                }}
              >
                <div className="panel-heading">
                  <h3>{entry.title}</h3>
                  {editing && (
                    <div className="row">
                      <button onClick={() => setCardId(entry.id)}>
                        Edit {entry.title}
                      </button>
                      <button
                        disabled={index === 0}
                        aria-label={`Move ${entry.title} up`}
                        onClick={() => move(entry.id, index - 1)}
                      >
                        ↑
                      </button>
                      <button
                        disabled={index === dashboard.cards.length - 1}
                        aria-label={`Move ${entry.title} down`}
                        onClick={() => move(entry.id, index + 1)}
                      >
                        ↓
                      </button>
                      <button
                        onClick={() =>
                          setDashboard({
                            ...dashboard,
                            cards: dashboard.cards.filter(
                              (item) => item.id !== entry.id,
                            ),
                          })
                        }
                      >
                        Remove {entry.title}
                      </button>
                    </div>
                  )}
                </div>
                {entry.source === "bookmarks" ? (
                  <div className="bookmark-links">
                    {entry.links.map((link, i) => (
                      <a
                        href={link.url}
                        key={i}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {link.title || link.url} ↗
                      </a>
                    ))}
                    {!entry.links.length && (
                      <p>Add the tools and websites you use most.</p>
                    )}
                  </div>
                ) : entry.source === "text" ? (
                  <p className="preserve">
                    {entry.text || "Add your notes or section introduction."}
                  </p>
                ) : ["bar", "pie", "number"].includes(entry.view) ? (
                  <DataChart card={entry} rows={rows} personName={personName} />
                ) : entry.view === "list" ? (
                  <ul className="dashboard-row-list">
                    {rows.map((row) => (
                      <li key={row.id}>
                        <button onClick={() => openRow(row)}>
                          {row.title}
                        </button>
                        <span>{row.status}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Work</th>
                          <th>Status</th>
                          <th>
                            {entry.source === "commissions"
                              ? "Commission"
                              : "Assigned to"}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => (
                          <tr
                            key={row.id}
                            aria-label={`Open ${row.title}`}
                            tabIndex={0}
                            onClick={() => openRow(row)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") openRow(row);
                            }}
                          >
                            <td>
                              <button
                                className="text-button"
                                onClick={() => openRow(row)}
                              >
                                {row.title}
                              </button>
                            </td>
                            <td>{row.status}</td>
                            <td>
                              {entry.source === "commissions"
                                ? `$${row.amount.toFixed(2)}`
                                : row.assigneeIds.map(personName).join(", ")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {!["bookmarks", "text"].includes(entry.source) &&
                  !rows.length && (
                    <p className="empty">
                      No work matches this card’s filters.
                    </p>
                  )}
              </section>
            );
          })}
      </div>
      {!dashboard.cards.length && (
        <p className="panel padded">
          Your dashboard is empty. Choose Customize my dashboard to add a card.
        </p>
      )}
    </section>
  );
}
function DataChart({
  card,
  rows,
  personName,
}: {
  card: DashboardCard;
  rows: CardRow[];
  personName: (id: string) => string;
}) {
  const groups = chartGroups(rows, card, personName),
    total = groups.reduce((sum, group) => sum + group.value, 0),
    max = Math.max(1, ...groups.map((group) => group.value));
  const colors = [
    "#3758c8",
    "#14866d",
    "#cf7b20",
    "#9860b7",
    "#c35376",
    "#487a98",
  ];
  const label = (value: number) =>
    card.measure === "amount"
      ? `$${value.toFixed(2)}`
      : `${value}${card.measure === "hours" ? "h" : ""}`;
  let progress = 0;
  const slices = groups.map((group, index) => {
    const start = progress;
    progress += total ? (group.value / total) * 100 : 0;
    return `${colors[index % colors.length]} ${start}% ${progress}%`;
  });
  if (card.view === "number")
    return <strong className="dashboard-number">{label(total)}</strong>;
  return (
    <figure
      className="personal-chart"
      aria-label={`${card.title}: ${card.measure} by ${card.groupBy}`}
    >
      {card.view === "pie" && total > 0 && (
        <div
          className="personal-pie"
          role="img"
          aria-label={groups
            .map((group) => `${group.label}: ${label(group.value)}`)
            .join(", ")}
          style={{ background: `conic-gradient(${slices.join(",")})` }}
        />
      )}
      <figcaption>
        {card.measure === "amount"
          ? "Commission (USD)"
          : card.measure === "hours"
            ? "Estimated hours"
            : "Count"}{" "}
        by {card.groupBy}
      </figcaption>
      {groups.map((group, index) => (
        <div className="personal-chart-row" key={group.label}>
          <span>{group.label}</span>
          {card.view === "bar" && (
            <div className="personal-bar-track">
              <div
                style={{
                  width: `${(group.value / max) * 100}%`,
                  background: colors[index % colors.length],
                }}
              />
            </div>
          )}
          <b>{label(group.value)}</b>
        </div>
      ))}
    </figure>
  );
}
function CardEditor({
  card,
  data,
  update,
  close,
}: {
  card: DashboardCard;
  data: Workspace;
  update: (card: DashboardCard) => void;
  close: () => void;
}) {
  const set = (patch: Partial<DashboardCard>) => update({ ...card, ...patch });
  return (
    <section
      className="panel padded dashboard-editor"
      aria-label="Card settings"
    >
      <h3>Edit card</h3>
      <label>
        Card title
        <input
          value={card.title}
          maxLength={120}
          onChange={(event) => set({ title: event.target.value })}
        />
      </label>
      <label>
        Card width
        <select
          value={card.width}
          onChange={(event) =>
            set({ width: event.target.value as DashboardCard["width"] })
          }
        >
          <option value="half">Half width</option>
          <option value="full">Full width</option>
        </select>
      </label>
      {!["bookmarks", "text"].includes(card.source) && (
        <>
          <label>
            Display as
            <select
              value={card.view}
              onChange={(event) =>
                set({ view: event.target.value as DashboardCard["view"] })
              }
            >
              {["list", "table", "bar", "pie", "number"].map((view) => (
                <option key={view}>{view}</option>
              ))}
            </select>
          </label>
          <label>
            X axis / group by
            <select
              value={card.groupBy}
              onChange={(event) =>
                set({ groupBy: event.target.value as DashboardCard["groupBy"] })
              }
            >
              {["status", "center", "assignee"].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            Y axis / measure
            <select
              value={card.measure}
              onChange={(event) =>
                set({ measure: event.target.value as DashboardCard["measure"] })
              }
            >
              <option value="count">Count</option>
              <option value="hours">Estimated hours</option>
              {card.source === "commissions" && (
                <option value="amount">Commission (USD)</option>
              )}
            </select>
          </label>
          <label>
            Include statuses (comma separated)
            <input
              value={card.statuses.join(", ")}
              onChange={(event) =>
                set({
                  statuses: event.target.value
                    .split(",")
                    .map((value) => value.trim()),
                })
              }
              onBlur={() => set({ statuses: card.statuses.filter(Boolean) })}
            />
          </label>
          <label>
            Include assignees
            <select
              multiple
              value={card.assigneeIds}
              onChange={(event) =>
                set({
                  assigneeIds: [...event.target.selectedOptions].map(
                    (option) => option.value,
                  ),
                })
              }
            >
              {data.users
                .filter((user) => user.active)
                .map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Center filter
            <select
              value={card.center}
              onChange={(event) => set({ center: event.target.value })}
            >
              <option value="">Current center and my assignments</option>
              <option value="*">All authorized centers</option>
              {[
                ...new Set(
                  data.tasks
                    .map((task) => task.center)
                    .concat(data.user.center),
                ),
              ].map((center) => (
                <option key={center}>{center}</option>
              ))}
            </select>
          </label>
          <label>
            Minimum value
            <input
              type="number"
              min="0"
              step="0.01"
              value={card.minimum}
              onChange={(event) => set({ minimum: Number(event.target.value) })}
            />
          </label>
        </>
      )}
      {card.source === "text" && (
        <label>
          Section text
          <textarea
            value={card.text}
            maxLength={5000}
            onChange={(event) => set({ text: event.target.value })}
          />
        </label>
      )}
      {card.source === "bookmarks" && (
        <>
          <p>Add buttons linking to the tools you use.</p>
          {card.links.map((link, index) => (
            <div className="bookmark-editor" key={index}>
              <label>
                Link title
                <input
                  value={link.title}
                  maxLength={120}
                  onChange={(event) =>
                    set({
                      links: card.links.map((item, i) =>
                        i === index
                          ? { ...item, title: event.target.value }
                          : item,
                      ),
                    })
                  }
                />
              </label>
              <label>
                Web address
                <input
                  type="url"
                  value={link.url}
                  onChange={(event) =>
                    set({
                      links: card.links.map((item, i) =>
                        i === index
                          ? { ...item, url: event.target.value }
                          : item,
                      ),
                    })
                  }
                />
              </label>
              <button
                onClick={() =>
                  set({ links: card.links.filter((_, i) => i !== index) })
                }
              >
                Remove link
              </button>
            </div>
          ))}
          <button
            disabled={card.links.length >= 30}
            onClick={() =>
              set({ links: [...card.links, { title: "", url: "" }] })
            }
          >
            Add bookmark button
          </button>
        </>
      )}
      <button onClick={close}>Done editing card</button>
      <small>Choose Save my workspace to keep your changes.</small>
    </section>
  );
}
