import type { Session, Wait } from "../shared/types.ts";
import { byId, make } from "./dom.ts";
import { elapsedText } from "./forecast.ts";

export interface Alert {
  session: Session;
  wait: Wait;
  others: number;
}

export type Chime = "alert" | "soft";

// Picks the longest wait that has not been dismissed on this device.
export function chooseAlert(sessions: Session[], dismissed: Set<string>): Alert | null {
  const open = sessions
    .flatMap((session) => session.waits.map((wait) => ({ session, wait })))
    .filter(({ wait }) => !dismissed.has(wait.id))
    .sort((a, b) => a.wait.since - b.wait.since);
  const [first] = open;
  return first ? { ...first, others: open.length - 1 } : null;
}

// Decides which chime to play, so that each question is heard once.
export class Chimes {
  readonly #heard = new Set<string>();
  #isFirst = true;

  next(sessions: Session[]): Chime | null {
    const waits = sessions.flatMap((session) => session.waits.map((wait) => wait.id));
    const questions = sessions
      .filter((session) => session.status === "asking")
      .map((session) => `${session.id} ${session.asking}  ${session.statusSince}`);
    const hasNewWait = this.#addNew(waits);
    const hasNewQuestion = this.#addNew(questions) && !this.#isFirst;
    this.#isFirst = false;
    return hasNewWait ? "alert" : hasNewQuestion ? "soft" : null;
  }

  #addNew(ids: string[]): boolean {
    const before = this.#heard.size;
    for (const id of ids) this.#heard.add(id);
    return this.#heard.size > before;
  }
}

function waitedText(alert: Alert, now: number): string {
  const elapsed = elapsedText(alert.wait.since, now);
  const name = alert.session.name;
  return elapsed === "just now" ? `${name} needs you` : `${name} has been waiting for ${elapsed}`;
}

// Shows the full-screen alert, or hides it when there is nothing to show.
export function updateAlert(alert: Alert | null, now: number): void {
  const element = byId("alert");
  element.hidden = alert === null;
  if (!alert) return;
  byId("alert-waited").textContent = waitedText(alert, now);
  byId("alert-others").textContent = alert.others > 0 ? `${alert.others} more waiting` : "";
  if (element.dataset.wait === alert.wait.id) return;

  element.dataset.wait = alert.wait.id;
  const { title, detail, options } = alert.wait;
  const body = byId("alert-body");
  const heading = make("h1", title.length > 90 ? "long" : "pixel", title);
  const choices = options.map(({ label, description }) =>
    make("li", "", make("b", "", label), description === "" ? "" : `, ${description}`),
  );
  body.replaceChildren(heading);
  if (detail !== "") body.append(make("pre", "", detail));
  if (choices.length > 0) body.append(make("ul", "", ...choices));
  body.scrollTop = 0;
}
