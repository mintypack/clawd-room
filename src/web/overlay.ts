import type { Limit, Session } from "../shared/types.ts";
import { byId, make } from "./dom.ts";
import { elapsedText } from "./forecast.ts";
import { sofaWidth } from "./layout.ts";
import { type Mood, waitingSince } from "./mood.ts";
import { type Box, boardBox, sofaBox } from "./scenery.ts";
import type { Desk, View } from "./view.ts";
import { type Board, boardOf, bubbleOf, timeOfDay, usageOf } from "./words.ts";

interface DeskElements {
  button: HTMLButtonElement;
  name: HTMLElement;
  facts: HTMLElement;
  bubble: HTMLElement;
  words: HTMLElement;
}

const hour = 3_600_000;
const stateClasses: Partial<Record<Session["status"], string>> = {
  waiting: "needs",
  asking: "asks",
  failed: "failed",
};
// How far each pose reaches above Clawd's head, in sprite pixels.
const reach: Partial<Record<Mood, number>> = {
  juggle: 7.5,
  smoke: 6,
  hammer: 3.5,
  conduct: 2.5,
  wave: 2.5,
  waveOnDesk: 4,
  alarm: 4,
  celebrate: 2.5,
  raiseHand: 2,
};

function place(element: HTMLElement, box: Partial<Box>, scale: number): void {
  const { style } = element;
  if (box.x !== undefined) style.left = `${box.x * scale}px`;
  if (box.y !== undefined) style.top = `${box.y * scale}px`;
  if (box.width !== undefined) style.width = `${box.width * scale}px`;
  if (box.height !== undefined) style.height = `${box.height * scale}px`;
}

function makeMeter(label: string, limit: Limit, windowMs: number, now: number): HTMLElement {
  const usage = usageOf(label, limit, windowMs, now);
  const fill = make("div", "fill");
  fill.style.width = `${usage.percent}%`;
  const words = make("p", "", make("span", "", usage.used), make("span", "outlook", usage.outlook));
  return make("div", `meter ${usage.level}`, words, make("div", "track", fill));
}

export function makeItems(items: Board["items"]): HTMLElement[] {
  return items.map(({ text, state }) => {
    const words = make("span", "item", text);
    return state === "plain" ? make("li", "", words) : make("li", state, make("i", "box"), words);
  });
}

function factsOf(session: Session, now: number): string {
  const since = session.status === "waiting" ? waitingSince(session) : session.statusSince;
  const context = session.contextPercent;
  const elapsed = elapsedText(since, now);
  return context === null ? elapsed : `${elapsed}, ${Math.round(context)}% context`;
}

// Keeps the HTML text on top of the canvas up to date.
export class Overlay {
  readonly #desks = new Map<string, DeskElements>();
  readonly #onTap: (id: string) => void;

  constructor(onTap: (id: string) => void) {
    this.#onTap = onTap;
  }

  update(view: View): void {
    const { scale, portrait } = view.screen;
    document.documentElement.style.setProperty("--scale", String(scale));
    document.body.classList.toggle("portrait", portrait);
    this.#updateUsage(view);
    this.#updateBoard(view);
    byId("clock").textContent = timeOfDay(view.now);
    place(byId("clock"), { x: 11, y: portrait ? 47 : 36 }, scale);
    this.#updateResting(view);
    this.#updateDesks(view);
  }

  // Hides the speech bubble of a Clawd who is still walking to the desk.
  hideBubbles(desks: Desk[], isWalking: (desk: Desk) => boolean): void {
    for (const desk of desks) {
      this.#desks.get(desk.session.id)?.bubble.classList.toggle("walking", isWalking(desk));
    }
  }

  #updateUsage({ state, now }: View): void {
    const meters: HTMLElement[] = [];
    if (state.fiveHour) meters.push(makeMeter("5-hour limit", state.fiveHour, 5 * hour, now));
    if (state.sevenDay) meters.push(makeMeter("Weekly limit", state.sevenDay, 168 * hour, now));
    byId("usage").replaceChildren(
      ...(meters.length > 0 ? meters : ["Usage shows up after Claude's next reply."]),
    );
  }

  #updateBoard(view: View): void {
    const element = byId("board");
    const box = boardBox(view);
    place(element, box, view.screen.scale);
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const rows = Math.max(
      1,
      Math.floor((box.height * view.screen.scale - 2.5 * rem) / (1.3 * rem)),
    );
    if (!view.board) {
      const hint = make("p", "", "Start Claude Code and it will show up here.");
      element.replaceChildren(make("h2", "pixel", "Nothing to do"), hint);
      return;
    }
    const { title, items } = boardOf(view.board, rows);
    element.replaceChildren(make("h2", "pixel", title), make("ul", "items", ...makeItems(items)));
  }

  #updateResting(view: View): void {
    const element = byId("resting");
    const sofa = sofaBox(view);
    const { width, height, scale } = view.screen;
    const count = view.sofaCount;
    element.hidden = !view.isConnected;
    if (view.desks.length === 0) {
      element.textContent = count > 0 ? `${count} resting` : "Nothing running";
    } else {
      element.textContent = count > 0 ? `${count} more resting` : "";
    }
    if (sofa) place(element, { x: sofa.x + 31, y: sofa.y + 29 }, scale);
    else place(element, { x: width / 2, y: height - 11 }, scale);
  }

  #updateDesks(view: View): void {
    const present = new Set(view.desks.map((desk) => desk.session.id));
    for (const [id, { button, bubble }] of this.#desks) {
      if (present.has(id)) continue;
      button.remove();
      bubble.remove();
      this.#desks.delete(id);
    }
    for (const desk of view.desks) this.#updateDesk(desk, view);
  }

  #elementsFor(id: string): DeskElements {
    const existing = this.#desks.get(id);
    if (existing) return existing;
    const name = make("b", "pixel");
    const facts = make("span");
    const button = make("button", "desk", name, facts);
    button.type = "button";
    button.addEventListener("click", () => this.#onTap(id));
    const words = make("span");
    const bubble = make("div", "bubble", words);
    byId("desks").append(button, bubble);
    const elements = { button, name, facts, bubble, words };
    this.#desks.set(id, elements);
    return elements;
  }

  #updateDesk({ session, spot, mood }: Desk, view: View): void {
    const { screen, desks, now } = view;
    const { scale } = screen;
    const { button, name, facts, bubble, words } = this.#elementsFor(session.id);
    const area = screen.portrait ? screen.width : screen.width - sofaWidth;
    const inRow = desks.filter((desk) => desk.spot.y === spot.y).length;
    const width = Math.min(area / inRow, 150) - 3;
    const top = spot.y - 10 * spot.unit;
    const isLong = session.name.length > 14;
    const plate = (isLong ? 3.4 : 2.8) * Math.max(14 / scale, 6);
    const bottom = spot.y + 9 * (spot.unit / 3) + (spot.unit > 2 ? 14 : 3) + plate;
    const size = spot.unit < 3 ? "small" : "";
    const state = stateClasses[session.status] ?? "";

    name.textContent = session.name;
    facts.textContent = factsOf(session, now);
    button.className = `desk ${size} ${state} ${isLong ? "long" : ""}`;
    place(button, { x: spot.x - width / 2, y: top, width, height: bottom - top }, scale);

    words.textContent = bubbleOf(session);
    bubble.classList.remove("small", "needs", "asks", "failed");
    for (const extra of [size, state]) if (extra !== "") bubble.classList.add(extra);
    place(bubble, { x: spot.x, y: spot.y - (8.5 + (reach[mood] ?? 1.5)) * spot.unit }, scale);
    bubble.style.maxWidth = `${width * scale}px`;
  }
}
