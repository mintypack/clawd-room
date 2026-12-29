import type { RoomState, StreamMessage } from "../shared/types.ts";
import { Chimes, chooseAlert, updateAlert } from "./alert.ts";
import { updateDetail } from "./detail.ts";
import { byId } from "./dom.ts";
import { Clock } from "./forecast.ts";
import { fitScreen } from "./layout.ts";
import { Overlay } from "./overlay.ts";
import { Room } from "./room.ts";
import { sampleState } from "./sample.ts";
import { Sound } from "./sound.ts";
import { drawClawd } from "./sprites.ts";
import { makeView, type View } from "./view.ts";

const frameMs = 30;

const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
const canvas = byId<HTMLCanvasElement>("scene");
const context = canvas.getContext("2d");
if (!context) throw new Error("This browser cannot draw the room");

const clock = new Clock();
const room = new Room(context, isStill);
const overlay = new Overlay(tapDesk);
const chimes = new Chimes();
const sound = new Sound();
const alertContext = byId<HTMLCanvasElement>("alert-clawd").getContext("2d");
const dismissed = new Set<string>();
let opened: string | null = null;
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
  const alert = chooseAlert(state.sessions, dismissed);
  updateAlert(alert, view.now);
  const detail = alert ? undefined : state.sessions.find((session) => session.id === opened);
  updateDetail(detail ?? null, view.now);
}

function updateSoundButton(): void {
  const label = sound.isMuted ? "Unmute" : "Mute";
  byId("sound").textContent = sound.isBlocked && !sound.isMuted ? "Tap to turn on sound" : label;
}

function closeDetail(): void {
  opened = null;
  update();
}

function receive(message: StreamMessage): void {
  clock.sync(message.now, Date.now());
  state = message.state;
  hasState = true;
  update();
  const chime = chimes.next(state.sessions);
  if (chime) sound.play(chime);
}

function tapDesk(id: string): void {
  tapped = id;
  opened = id;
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
  if (alertContext && !byId("alert").hidden) {
    alertContext.clearRect(0, 0, 64, 48);
    drawClawd(alertContext, 14, 13, 3, "wave", isStill ? 1000 : time);
  }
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
byId("alert").addEventListener("click", () => {
  const alert = chooseAlert(state.sessions, dismissed);
  if (alert) dismissed.add(alert.wait.id);
  update();
});
byId("detail-close").addEventListener("click", closeDetail);
byId("room").addEventListener("click", (event) => {
  const isOutside = event.target instanceof Element && !event.target.closest("#detail, .desk");
  if (opened !== null && isOutside) closeDetail();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && opened !== null) closeDetail();
});
// The first tap anywhere turns sound on. Later taps on the button mute and unmute it.
addEventListener("click", async (event) => {
  const wasBlocked = sound.isBlocked;
  if (wasBlocked) await sound.unlock();
  const isButton = event.target instanceof Element && event.target.closest("#sound") !== null;
  if (isButton && (!wasBlocked || sound.isMuted)) sound.toggleMute();
  if (isButton && !sound.isMuted) sound.play("soft");
  updateSoundButton();
});
updateSoundButton();
addEventListener("resize", () => hasState && update());
setInterval(() => hasState && update(), 1000);
requestAnimationFrame(frame);
