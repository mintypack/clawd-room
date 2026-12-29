import type { Session } from "../shared/types.ts";
import { drawScenery, type Fill, sofaBox } from "./scenery.ts";
import { drawClawd, drawCrouton } from "./sprites.ts";
import { TeamColors } from "./teams.ts";
import type { Desk, View } from "./view.ts";

interface Actor {
  x: number;
  y: number;
  unit: number;
}

interface Mini {
  id: string;
  startedAt: number;
  endedAt: number | null;
}

const maxMinis = 3;
const miniUnit = 1.5;
const tripMs = 1400;
const hopMs = 350;
const sweepMs = 2000;
const confettiMs = 4000;
const minSpeed = 90;
const confettiColors = ["#ffd24a", "#8fd6b4", "#7cc7ff", "#c9a7ff", "#f6efe2"];

// Finds a point along a path of two straight legs.
function alongPath(points: [number, number][], progress: number): [number, number] {
  const scaled = Math.min(1, Math.max(0, progress)) * (points.length - 1);
  const leg = Math.min(points.length - 2, Math.floor(scaled));
  const [x1, y1] = points[leg] ?? [0, 0];
  const [x2, y2] = points[leg + 1] ?? [x1, y1];
  const part = scaled - leg;
  return [x1 + (x2 - x1) * part, y1 + (y2 - y1) * part];
}

// Draws the room and remembers who is walking where.
export class Room {
  readonly #context: CanvasRenderingContext2D;
  readonly #isStill: boolean;
  readonly #actors = new Map<string, Actor>();
  readonly #minis = new Map<string, Mini[]>();
  readonly #hops = new Map<string, number>();
  readonly #teams = new TeamColors();
  #leaving: Actor[] = [];
  #hasOpened = false;
  #lastTime = 0;

  constructor(context: CanvasRenderingContext2D, isStill: boolean) {
    this.#context = context;
    this.#isStill = isStill;
  }

  hop(id: string, time: number): void {
    this.#hops.set(id, time);
  }

  isWalking({ session, spot }: Desk): boolean {
    const actor = this.#actors.get(session.id);
    return actor !== undefined && Math.abs(actor.x - spot.x) > 2;
  }

  draw(view: View, time: number): void {
    const context = this.#context;
    const { width, height } = view.screen;
    const fill: Fill = (color, x, y, w, h) => {
      context.fillStyle = color;
      context.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    };
    this.#move(view, time);
    drawScenery(fill, view, time);
    const sofa = sofaBox(view);
    if (sofa && (view.desks.length === 0 || view.sofaCount > 0)) {
      drawClawd(context, sofa.x + 19, sofa.y - 4, 2, "rest", time);
    }
    const backToFront = view.desks.toSorted((a, b) => a.spot.y - b.spot.y);
    for (const desk of backToFront) {
      this.#drawDesk(fill, desk, view, time, desk === view.desks[0]);
    }
    for (const actor of this.#leaving) {
      const x = actor.x - 6 * actor.unit;
      drawClawd(context, x, actor.y + 4 * actor.unit, actor.unit, "walk", time);
    }
    if (view.floorFree) {
      for (const desk of view.desks) this.#drawMinis(fill, desk, view, time);
    }
    if (view.isDimmed) this.#cover("#0f1826", 0.5, width, height);
    if (view.desks.some((desk) => desk.mood === "alarm")) {
      const glow = this.#isStill ? 0.5 : (1 - Math.cos((time * Math.PI) / 1000)) / 2;
      this.#cover("#ffd24a", 0.25 * glow, width, height);
    }
  }

  #cover(color: string, alpha: number, width: number, height: number): void {
    this.#context.globalAlpha = alpha;
    this.#context.fillStyle = color;
    this.#context.fillRect(0, 0, width, height);
    this.#context.globalAlpha = 1;
  }

  // Walks each Clawd toward the assigned desk, and closed sessions out of the room.
  #move(view: View, time: number): void {
    const seconds = Math.min(0.1, (time - this.#lastTime) / 1000);
    this.#lastTime = time;
    const seated = new Set(view.desks.map((desk) => desk.session.id));
    const door = view.screen.width + 40;

    for (const [id, actor] of this.#actors) {
      if (seated.has(id)) continue;
      this.#actors.delete(id);
      this.#minis.delete(id);
      this.#hops.delete(id);
      if (!this.#isStill) this.#leaving.push(actor);
    }
    for (const actor of this.#leaving) actor.x += minSpeed * 1.5 * seconds;
    this.#leaving = this.#leaving.filter((actor) => actor.x < door);

    for (const { session, spot } of view.desks) {
      // Colors are given out in desk order.
      this.#teams.colorOf(session.folder);
      const x = this.#hasOpened && !this.#isStill ? door : spot.x;
      const actor = this.#actors.get(session.id) ?? { x, y: spot.y, unit: spot.unit };
      const gap = spot.x - actor.x;
      const step = Math.max(minSpeed, Math.abs(gap) * 2.7) * seconds;
      actor.x = this.#isStill || Math.abs(gap) <= step ? spot.x : actor.x + Math.sign(gap) * step;
      actor.y = spot.y;
      actor.unit = spot.unit;
      this.#actors.set(session.id, actor);
      this.#updateMinis(session, time);
    }
    this.#hasOpened = true;
  }

  #updateMinis(session: Session, time: number): void {
    const running = new Set(session.subagents.map((subagent) => subagent.id));
    const minis = this.#minis.get(session.id) ?? [];
    for (const mini of minis) if (!running.has(mini.id)) mini.endedAt ??= time;
    const present = minis.filter((mini) => mini.endedAt === null || time - mini.endedAt < tripMs);
    if (present.length < minis.length) this.#hops.set(session.id, time);
    for (const id of running) {
      if (present.length >= maxMinis) break;
      if (!present.some((mini) => mini.id === id)) {
        present.push({ id, startedAt: time, endedAt: null });
      }
    }
    this.#minis.set(session.id, present);
  }

  #drawMinis(fill: Fill, { session, spot }: Desk, view: View, time: number): void {
    const minis = this.#minis.get(session.id) ?? [];
    for (const [index, mini] of minis.entries()) {
      const out = this.#isStill ? 1 : (time - mini.startedAt) / tripMs;
      const back = mini.endedAt === null ? 0 : (time - mini.endedAt) / tripMs;
      const progress = mini.endedAt === null ? Math.min(1, out) : 1 - back;
      const place = spot.x + (index - (minis.length - 1) / 2) * 26;
      const side = place > spot.x ? 40 : -40;
      const floor = view.screen.height - 20;
      // The path goes around the side of the desk, so it never crosses the session name.
      const [x, y] = alongPath(
        [
          [spot.x + side * 0.7, spot.y + 6],
          [spot.x + side, spot.y + 24],
          [place, floor],
        ],
        progress,
      );
      const isMoving = progress < 1;
      const pose = isMoving ? "walk" : "type";
      drawClawd(this.#context, x - 6 * miniUnit, y, miniUnit, pose, time + index * 270);
      if (mini.endedAt !== null) {
        fill("#f6efe2", x - 5, y - 9, 10, 8);
        fill("#8fa3b5", x - 3, y - 7, 6, 1);
        fill("#8fa3b5", x - 3, y - 5, 6, 1);
      } else if (!isMoving) {
        fill("#1d2a38", x - 5, y + 9, 10, 6);
        fill(this.#teams.colorOf(session.folder), x - 1, y + 11, 2, 2);
      }
    }
  }

  #drawDesk(fill: Fill, desk: Desk, view: View, time: number, hasCrouton: boolean): void {
    const { session, spot, mood } = desk;
    const { x, y, unit } = spot;
    const k = unit / 3;
    const team = this.#teams.colorOf(session.folder);
    const actor = this.#actors.get(session.id) ?? { x, y, unit };
    const isWalking = this.isWalking(desk);
    const isOnDesk = !isWalking && (mood === "waveOnDesk" || mood === "alarm");
    const hopAge = time - (this.#hops.get(session.id) ?? Number.NEGATIVE_INFINITY);
    const hop = hopAge < hopMs ? 3 * unit * Math.sin((hopAge / hopMs) * Math.PI) : 0;
    const bodyTop = y - (isOnDesk ? 10 : 8.5) * unit - hop;
    const drawBody = () => {
      const pose = isWalking ? "walk" : mood;
      drawClawd(this.#context, actor.x - 6 * unit, bodyTop, unit, pose, time + x * 7);
    };

    if (!isOnDesk) drawBody();
    fill("#e0b27a", x - 34 * k, y, 68 * k, 6 * k);
    fill(team, x - 34 * k, y + 6 * k, 68 * k, 3 * k);
    fill("#b98a56", x - 30 * k, y + 9 * k, 4 * k, 13 * k);
    fill("#b98a56", x + 26 * k, y + 9 * k, 4 * k, 13 * k);
    if (isOnDesk) drawBody();

    this.#drawPapers(fill, desk, view.now);
    if (!isWalking && !isOnDesk) this.#drawProp(fill, desk, team);
    if (hasCrouton) drawCrouton(this.#context, x + 21 * k, y - 8 * k, unit, time);
    if (mood === "smoke") this.#drawSmoke(fill, desk, time);
    if (mood === "celebrate") this.#drawConfetti(fill, desk, view.now, time);
  }

  // The pile grows with the used context and is swept away when the session compacts.
  #drawPapers(fill: Fill, { session, spot }: Desk, now: number): void {
    const k = spot.unit / 3;
    const age = session.compactedAt === null ? sweepMs : now - session.compactedAt;
    const sweep = Math.min(1, Math.max(0, age / sweepMs));
    const isSweeping = sweep < 1;
    const sheets = Math.round((session.contextPercent ?? 0) / 9);
    for (let index = 0; index < sheets; index++) {
      const slide = isSweeping ? sweep * (50 + index * 4) * k : 0;
      const drop = isSweeping ? sweep * sweep * 40 * k : 0;
      const left = spot.x - 32 * k + (index % 3) - slide;
      const top = spot.y - (index + 1) * 1.6 * k + drop;
      const color = index % 2 ? "#d8cfbd" : "#f6efe2";
      fill(color, left, top, 12 * k, Math.max(1, 1.6 * k));
    }
  }

  #drawProp(fill: Fill, { spot, mood }: Desk, team: string): void {
    const { x, y } = spot;
    const k = spot.unit / 3;
    if (mood === "telescope") return;
    if (mood === "read") {
      fill("#c9574a", x - 10 * k, y - 8 * k, 20 * k, 8 * k);
      fill("#f6efe2", x - 9 * k, y - 9 * k, 8 * k, 7 * k);
      fill("#f6efe2", x + k, y - 9 * k, 8 * k, 7 * k);
      return;
    }
    const light = mood === "smoke" ? "#ff6b5a" : mood === "rest" ? "#35506b" : team;
    fill("#1d2a38", x - 10 * k, y - 9 * k, 20 * k, 9 * k);
    fill(light, x - 2 * k, y - 6 * k, 4 * k, 3 * k);
  }

  #drawSmoke(fill: Fill, { spot }: Desk, time: number): void {
    const k = spot.unit / 3;
    for (let puff = 0; puff < 5; puff++) {
      const progress = (time / 2200 + puff / 5) % 1;
      const size = (3 + progress * 6) * k;
      const sway = Math.sin(progress * 6 + puff) * 6 * k;
      this.#context.globalAlpha = (1 - progress) * 0.8;
      fill("#b9b4bd", spot.x + sway - size / 2, spot.y - (9 + progress * 42) * k, size, size);
    }
    this.#context.globalAlpha = 1;
  }

  #drawConfetti(fill: Fill, { session, spot }: Desk, now: number, time: number): void {
    const age = (now - session.statusSince) / 1000;
    if (this.#isStill || age < 0 || age * 1000 > confettiMs) return;
    for (let piece = 0; piece < 60; piece++) {
      const angle = piece * 2.4;
      const speed = 26 + ((piece * 17) % 40);
      const x = spot.x + Math.cos(angle) * speed * Math.min(age, 1.4);
      const y = spot.y - 34 * (spot.unit / 3) - speed * age + 26 * age * age;
      const color = confettiColors[piece % confettiColors.length] ?? "#ffd24a";
      fill(color, x, y, 2, 2 + ((Math.floor(time / 150) + piece) % 2));
    }
  }
}
