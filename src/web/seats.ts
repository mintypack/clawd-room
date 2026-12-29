import type { Session } from "../shared/types.ts";

const maxDesks = 6;
const sofaAfter = 2 * 60 * 60 * 1000;

function isResting(session: Session, now: number): boolean {
  if (session.status === "waiting" || session.status === "working") return false;
  return now - session.lastActive >= sofaAfter;
}

// Decides who sits at a desk. Sessions keep the order in which they first sat down.
export function assignSeats(
  previous: string[],
  sessions: Session[],
  now: number,
): { desks: string[]; sofa: string[] } {
  const active = sessions.filter((session) => !isResting(session, now));
  const byId = new Map(active.map((session) => [session.id, session]));
  const desks = previous.filter((id) => byId.has(id));
  const newcomers = active
    .filter((session) => !desks.includes(session.id))
    .sort((a, b) => Number(b.status === "waiting") - Number(a.status === "waiting"));

  for (const session of newcomers) {
    if (desks.length < maxDesks) {
      desks.push(session.id);
      continue;
    }
    if (session.status !== "waiting") continue;
    const [replaced] = desks
      .flatMap((id) => byId.get(id) ?? [])
      .filter((seated) => seated.status !== "waiting")
      .sort(
        (a, b) =>
          Number(a.status === "working") - Number(b.status === "working") ||
          a.lastActive - b.lastActive,
      );
    if (replaced) desks[desks.indexOf(replaced.id)] = session.id;
  }
  const sofa = sessions.map((session) => session.id).filter((id) => !desks.includes(id));
  return { desks, sofa };
}
