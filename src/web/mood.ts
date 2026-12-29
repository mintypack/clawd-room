import type { Activity, Session } from "../shared/types.ts";

export type Mood =
  | "wave"
  | "waveOnDesk"
  | "alarm"
  | "raiseHand"
  | "smoke"
  | "conduct"
  | "juggle"
  | "type"
  | "read"
  | "hammer"
  | "telescope"
  | "celebrate"
  | "rest";

const standsAfter = 2 * 60_000;
const alarmsAfter = 5 * 60_000;
const celebratesFor = 4000;

const activityMoods: Record<Activity, Mood> = {
  run: "type",
  read: "read",
  edit: "hammer",
  web: "telescope",
};

export function waitingSince(session: Session): number {
  return Math.min(...session.waits.map((wait) => wait.since));
}

// Decides what Clawd acts out for a session.
export function moodOf(session: Session, floorFree: boolean, now: number): Mood {
  switch (session.status) {
    case "waiting": {
      const waited = now - waitingSince(session);
      return waited >= alarmsAfter ? "alarm" : waited >= standsAfter ? "waveOnDesk" : "wave";
    }
    case "asking":
      return "raiseHand";
    case "failed":
      return "smoke";
  }
  if (session.subagents.length > 0) return floorFree ? "conduct" : "juggle";
  if (session.status === "working") return activityMoods[session.activity];
  const isFresh = session.status === "finished" && now - session.statusSince < celebratesFor;
  return isFresh ? "celebrate" : "rest";
}
