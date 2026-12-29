import type { RoomState, StreamMessage } from "../shared/types.ts";
import { byId } from "./dom.ts";
import { Clock } from "./forecast.ts";
import { fitScreen } from "./layout.ts";
import { Overlay } from "./overlay.ts";
import { Room } from "./room.ts";
import { sampleState } from "./sample.ts";
import { makeView, type View } from "./view.ts";

const frameMs = 30;

const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
const canvas = byId<HTMLCanvasElement>("scene");
const context = canvas.getContext("2d");
if (!context) throw new Error("This browser cannot draw the room");

const clock = new Clock();
const room = new Room(context, isStill);
const overlay = new Overlay(tapDesk);
let state: RoomState = { sessions: [], fiveHour: null, sevenDay: null };
let hasState = false;
let tapped: string | null = null;
let desks: string[] = [];
let view: View;

function update(): void {
  const screen = fitScreen(innerWidth, innerHeight);
  view = makeView(state, desks, tapped, screen, clock.now(Date.now()), true);
  desks = view.desks.map((desk) => desk.session.id);
  if (canvas.width !== screen.width || canvas.height !== screen.height) {
    canvas.width = screen.width;
    canvas.height = screen.height;
    canvas.style.width = `${screen.width * screen.scale}px`;
    canvas.style.height = `${screen.height * screen.scale}px`;
  }
  overlay.update(view);
}

function receive(message: StreamMessage): void {
  clock.sync(message.now, Date.now());
  state = message.state;
  hasState = true;
  update();
}

function tapDesk(id: string): void {
  tapped = id;
  room.hop(id, performance.now());
  update();
}

let lastFrame = 0;
function frame(time: number): void {
  requestAnimationFrame(frame);
  if (!hasState || time - lastFrame < (isStill ? 1000 : frameMs)) return;
  lastFrame = time;
  view.now = clock.now(Date.now());
  room.draw(view, isStill ? 1000 : time);
  overlay.hideBubbles(view.desks, (desk) => room.isWalking(desk));
}

const sample = sampleState(new URLSearchParams(location.search).get("sample") ?? "", Date.now());
if (sample) {
  receive({ now: Date.now(), state: sample });
} else {
  new EventSource("/events").addEventListener("message", (event) => {
    receive(JSON.parse(event.data) as StreamMessage);
  });
}
addEventListener("resize", () => hasState && update());
setInterval(() => hasState && update(), 1000);
requestAnimationFrame(frame);
