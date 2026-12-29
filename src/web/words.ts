import type { Limit, Session } from "../shared/types.ts";
import { forecast } from "./forecast.ts";

export interface Usage {
  used: string;
  outlook: string;
  percent: number;
  level: "good" | "low" | "out";
}

export interface Board {
  title: string;
  items: { text: string; state: "done" | "now" | "next" | "plain" }[];
}

const hour = 3_600_000;

export function timeOfDay(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function resetText(resetsAt: number, now: number): string {
  const left = resetsAt - now;
  if (left >= 24 * hour) {
    return `resets ${new Date(resetsAt).toLocaleDateString("en", { weekday: "long" })}`;
  }
  const minutes = Math.max(1, Math.round(left / 60_000));
  const hours = Math.floor(minutes / 60);
  return `resets in ${hours > 0 ? `${hours}h ` : ""}${minutes % 60}m`;
}

export function usageOf(label: string, limit: Limit, windowMs: number, now: number): Usage {
  const outlook = forecast(limit, windowMs, now);
  if (outlook.kind === "reset") return { used: label, outlook: "reset", percent: 0, level: "good" };
  const reset = resetText(limit.resetsAt, now);
  const usage: Usage = {
    used: `${label}, ${Math.round(limit.usedPercent)}% used`,
    outlook: reset,
    percent: Math.min(100, limit.usedPercent),
    level: "good",
  };
  switch (outlook.kind) {
    case "hidden":
      return usage;
    case "lasts":
      return { ...usage, outlook: `on pace, ${reset}` };
    case "usedUp":
      return { ...usage, outlook: `used up, ${reset}`, level: "out" };
    case "runsOut": {
      const at = timeOfDay(outlook.at);
      const day =
        outlook.at - now >= 24 * hour
          ? new Date(outlook.at).toLocaleDateString("en", { weekday: "long" })
          : at;
      return { ...usage, outlook: `runs out around ${day}, ${reset}`, level: "low" };
    }
  }
}

export function bubbleOf(session: Session): string {
  if (session.status === "waiting") return session.waits[0]?.title ?? session.line;
  if (session.status === "asking") return session.asking ?? session.line;
  const count = session.subagents.length;
  if (count > 0 && session.status !== "failed") {
    return count === 1 ? "1 subagent is working" : `${count} subagents are working`;
  }
  return session.line;
}

export function boardOf(session: Session, rows: number): Board {
  if (session.tasks.length === 0) {
    const items = session.actions.slice(0, rows);
    return {
      title: `${session.name} lately`,
      items: items.map((action) => ({ text: action.text, state: "plain" })),
    };
  }
  const current = session.tasks.findIndex((task) => !task.done);
  const latestStart = Math.max(0, session.tasks.length - rows);
  const start = current < 0 ? latestStart : Math.min(latestStart, Math.max(0, current - 1));
  return {
    title: `${session.name} tasks`,
    items: session.tasks.slice(start, start + rows).map((task, index) => ({
      text: task.subject,
      state: task.done ? "done" : start + index === current ? "now" : "next",
    })),
  };
}

export function chooseBoard(sessions: Session[], tapped: string | null): Session | null {
  const chosen = sessions.find((session) => session.id === tapped);
  const [latest] = sessions.toSorted((a, b) => b.lastActive - a.lastActive);
  return chosen ?? latest ?? null;
}
