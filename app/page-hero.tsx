"use client";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowUpRight,
  Plus,
  Sparkles,
  Check,
  Circle,
  ChevronDown,
  LayoutGrid,
} from "lucide-react";
export type HeroAction = {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  icon?: "plus" | "grid" | "arrow";
};
type Actions = { primary?: HeroAction; secondary?: HeroAction };
const ActionContext = createContext<{
  active?: boolean;
  actions: Actions;
  register: (owner: string, actions: Actions | null) => void;
}>({ actions: {}, register: () => {} });
export function HeroActionProvider({ children }: { children: ReactNode }) {
  const [registered, setRegistered] = useState<Map<string, Actions>>(
    () => new Map(),
  );
  const register = useRef((owner: string, actions: Actions | null) =>
    setRegistered((current) => {
      const next = new Map(current);
      if (actions) next.set(owner, actions);
      else next.delete(owner);
      return next;
    }),
  ).current;
  const actions = [...registered.values()].at(-1) ?? {};
  return (
    <ActionContext.Provider value={{ active: true, actions, register }}>
      {children}
    </ActionContext.Provider>
  );
}
export const useRegisteredHeroActions = () => useContext(ActionContext).actions;
export function usePageHeroActions(actions: Actions) {
  const id = useId(),
    context = useContext(ActionContext),
    latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    context.register(id, {
      primary: actions.primary
        ? {
            ...actions.primary,
            onClick: () => latest.current.primary?.onClick(),
          }
        : undefined,
      secondary: actions.secondary
        ? {
            ...actions.secondary,
            onClick: () => latest.current.secondary?.onClick(),
          }
        : undefined,
    });
    return () => context.register(id, null);
  }, [
    id,
    context.register,
    actions.primary?.label,
    actions.primary?.disabled,
    actions.secondary?.label,
    actions.secondary?.disabled,
  ]);
  return !!context.active;
}
const descriptions: Record<string, string> = {
  Overview: "A clear view of today. Make your next move.",
  "Center Home": "Your people, priorities, and progress. Together.",
  "Tasks & Workload": "Everything to do. One place to move it forward.",
  "Cross-center Work": "Keep shared work moving across your teams.",
  "My work": "Your priorities. Your pace. Your next step.",
  Inbox: "Stay in the loop. Keep the conversation moving.",
  Calendar: "Make room for the work that matters.",
  Settings: "Make BizCore work the way you do.",
  Team: "Good work starts with the right people.",
  Reports: "See the progress behind the numbers.",
  "Content Calendar": "Plan it. Review it. Put it out into the world.",
  "Content Studio": "Give your next great idea a place to grow.",
  "Goals & priorities": "Turn your ambitions into visible progress.",
  Decisions: "Clear the blockers. Keep your business moving.",
  "Work & delivery": "From a clear plan to a job well done.",
  Processes: "A consistent way to do your best work.",
  "Issues & risks": "Spot what needs attention. Take the next step.",
  "Finance overview": "Stay close to your numbers. Plan with confidence.",
  "Integration Controls": "Connect your tools. Keep your work in sync.",
  "Team portal": "Your clients, your work, your next step.",
};
export const heroDescription = (page: string, title: string) =>
  descriptions[page] ??
  descriptions[title] ??
  "A little more clarity. A lot more progress.";
export function PageHero({
  title,
  eyebrow,
  welcome,
  description,
  primary,
  secondary,
  tools,
  stats = [],
  progress = 0,
  compact = false,
}: {
  title: string;
  eyebrow: string;
  welcome: string;
  description: string;
  primary?: HeroAction;
  secondary?: HeroAction;
  tools?: ReactNode;
  stats?: { label: string; value: number | string; onClick?: () => void }[];
  progress?: number;
  compact?: boolean;
}) {
  const action = (a: HeroAction, main: boolean) => (
    <button
      type="button"
      className={main ? "primary hero-primary" : "hero-secondary"}
      disabled={a.disabled}
      onClick={a.onClick}
    >
      {a.icon === "plus" ? (
        <Plus size={16} />
      ) : a.icon === "grid" ? (
        <LayoutGrid size={16} />
      ) : (
        <ArrowUpRight size={16} />
      )}
      {a.label}
    </button>
  );
  return (
    <section
      className={`page-hero ${compact ? "compact" : ""}`}
      aria-label={`${title} overview`}
    >
      <div className="page-hero-content">
        <div className="hero-eyebrow">
          <span className="hero-status-dot" />
          {eyebrow}
          <span className="hero-welcome">{welcome}</span>
        </div>
        <h1>{title}</h1>
        <p>{description}</p>
        <div className="hero-actions">
          {primary && action(primary, true)}
          {secondary && action(secondary, false)}
          {tools && <div className="hero-tools">{tools}</div>}
        </div>
        {!!stats.length && (
          <div className="hero-stats">
            {stats.map((stat) =>
              stat.onClick ? (
                <button key={stat.label} onClick={stat.onClick}>
                  <b>{stat.value}</b>
                  <span>{stat.label}</span>
                </button>
              ) : (
                <div key={stat.label}>
                  <b>{stat.value}</b>
                  <span>{stat.label}</span>
                </div>
              ),
            )}
          </div>
        )}
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="hero-art-orbit orbit-one" />
        <div className="hero-art-orbit orbit-two" />
        <div className="hero-art-panel">
          <div className="hero-art-top">
            <span className="hero-art-icon">
              <Sparkles size={17} />
            </span>
            <span>
              Make space
              <br />
              <b>for progress.</b>
            </span>
            <ArrowUpRight size={17} />
          </div>
          <div className="hero-art-chart">
            <svg viewBox="0 0 200 82">
              <defs>
                <linearGradient
                  id="hero-chart-fill"
                  x1="0"
                  x2="0"
                  y1="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#75b8a6" stopOpacity=".3" />
                  <stop offset="100%" stopColor="#75b8a6" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M0 67 C18 65 26 80 44 56 S65 64 84 41 S110 58 130 29 S158 43 175 15 S189 22 200 7 L200 82 L0 82Z"
                fill="url(#hero-chart-fill)"
              />
              <path
                d="M0 67 C18 65 26 80 44 56 S65 64 84 41 S110 58 130 29 S158 43 175 15 S189 22 200 7"
                fill="none"
                stroke="#2d806c"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div className="hero-art-check">
            <Check size={12} />
            <span>One step closer</span>
            <span>↗</span>
          </div>
        </div>
        <div className="hero-progress-chip">
          <div
            style={{
              background: `conic-gradient(#0b7665 ${Math.max(0, Math.min(100, progress))}%, #dfece7 0)`,
            }}
          >
            <span>
              <Check size={13} />
            </span>
          </div>
          <span>
            Moving forward<b>{Math.round(progress)}% complete</b>
          </span>
        </div>
        <span className="hero-art-spark">✦</span>
      </div>
    </section>
  );
}
