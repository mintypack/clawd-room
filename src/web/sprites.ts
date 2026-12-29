import type { Mood } from "./mood.ts";

export type Pose = Mood | "walk";

const skin = "#dd7a56";
const dark = "#1d2a38";
const paper = "#f6efe2";

type Draw = (color: string, x: number, y: number, width: number, height: number) => void;

// Returns a function that draws rectangles measured in sprite pixels, without gaps between them.
function spriteDraw(context: CanvasRenderingContext2D, x: number, y: number, unit: number): Draw {
  return (color, a, b, width, height) => {
    const left = Math.round(x + a * unit);
    const top = Math.round(y + b * unit);
    const right = Math.max(left + 1, Math.round(x + (a + width) * unit));
    const bottom = Math.max(top + 1, Math.round(y + (b + height) * unit));
    context.fillStyle = color;
    context.fillRect(left, top, right - left, bottom - top);
  };
}

function armHeights(pose: Pose, beat: number): [number, number] {
  switch (pose) {
    case "wave":
    case "waveOnDesk":
    case "alarm":
      return [3, beat ? -1 : 1];
    case "raiseHand":
      return [5, -1];
    case "celebrate":
      return beat ? [-1, -1] : [1, 1];
    case "type":
      return beat ? [4, 5] : [5, 4];
    case "juggle":
      return beat ? [1, 2] : [2, 1];
    case "hammer":
      return [5, beat ? 1 : 4];
    case "telescope":
      return [4, 2];
    case "conduct":
      return beat ? [3, 1] : [1, 3];
    default:
      return [5, 5];
  }
}

function drawEyes(draw: Draw, pose: Pose, time: number): void {
  if (pose === "rest") {
    draw(dark, 2, 4, 2, 0.5);
    draw(dark, 8, 4, 2, 0.5);
    return;
  }
  if (pose === "smoke") {
    for (const eye of [2, 7]) {
      for (const [x, y] of [
        [0, 0],
        [2, 0],
        [1, 1],
        [0, 2],
        [2, 2],
      ] as const) {
        draw(dark, eye + x, 2 + y, 1, 1);
      }
    }
    return;
  }
  const height = time % 3600 < 140 ? 0.5 : 2;
  const top = pose === "read" ? 3 : 2;
  draw(dark, 3, top, 1, height);
  draw(dark, 8, top, 1, height);
}

function drawJuggledSubagents(draw: Draw, time: number): void {
  for (const offset of [0, 0.5]) {
    const progress = (time / 1500 + offset) % 1;
    const x = progress * 13 - 2;
    const y = -1 - Math.sin(progress * Math.PI) * 6;
    const light = "#f3b08f";
    draw(light, x, y, 3, 2);
    draw(light, x, y + 2, 0.7, 0.7);
    draw(light, x + 2.3, y + 2, 0.7, 0.7);
    draw(dark, x + 0.6, y + 0.5, 0.5, 0.7);
    draw(dark, x + 1.9, y + 0.5, 0.5, 0.7);
  }
}

function drawSleepMarks(context: CanvasRenderingContext2D, draw: Draw, time: number): void {
  for (const offset of [0, 1 / 3, 2 / 3]) {
    const progress = (time / 3000 + offset) % 1;
    const x = 11 + progress * 4;
    const y = -1 - progress * 6;
    context.globalAlpha = 1 - progress;
    draw(paper, x, y, 2, 0.5);
    draw(paper, x + 1, y + 0.5, 0.5, 0.5);
    draw(paper, x + 0.5, y + 1, 0.5, 0.5);
    draw(paper, x, y + 1.5, 2, 0.5);
  }
  context.globalAlpha = 1;
}

// Draws Clawd with (x, y) as the top left of the body and `unit` as the size of a sprite pixel.
export function drawClawd(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  unit: number,
  pose: Pose,
  time: number,
): void {
  const beat = Math.floor(time / 200) % 2;
  const isBouncing = ["wave", "waveOnDesk", "alarm", "celebrate"].includes(pose);
  const draw = spriteDraw(context, x, isBouncing ? y - beat * unit : y, unit);
  const top = pose === "rest" ? 1 + (Math.floor(time / 900) % 2) * 0.4 : 0;

  draw(skin, 0, top, 12, 8 - top);
  for (const [index, leg] of [1, 3, 8, 10].entries()) {
    draw(skin, leg, 8, 1, pose === "walk" && (index + beat) % 2 ? 1 : 2);
  }
  const [left, right] = armHeights(pose, beat);
  draw(skin, -2, left, 2, 2);
  draw(skin, 12, right, 2, 2);
  if (pose === "raiseHand") draw(skin, 12, 0, 2, 3);
  drawEyes(draw, pose, time);

  if (pose === "hammer") {
    const handle = beat ? -3 : 1;
    draw("#b98a56", 13, handle + 1, 1, 4);
    draw("#c9d3dc", 11.5, handle - 1, 4, 2);
  }
  if (pose === "telescope") {
    draw("#e0b27a", 9, 1.5, 5, 2);
    draw("#c9d3dc", 14, 1, 3, 3);
  }
  if (pose === "conduct") {
    for (const step of [0, 1, 2]) draw(paper, 14 + step, (beat ? 0 : 2) - step, 1, 1);
  }
  if (pose === "juggle") drawJuggledSubagents(draw, time);
  if (pose === "rest") drawSleepMarks(context, draw, time);
}

// Draws Crouton the cup with (x, y) as its top left corner.
export function drawCrouton(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  unit: number,
  time: number,
): void {
  const draw = spriteDraw(context, x, y, unit / 3);
  const drift = Math.floor(time / 500) % 2;
  draw(paper, 0, 0, 8, 8);
  draw(paper, 8, 2, 2, 4);
  draw("#7a4a35", 1, 0, 6, 1);
  draw(dark, 2, 3, 1, 1.3);
  draw(dark, 5, 3, 1, 1.3);
  draw(dark, 3, 5, 2, 1);
  draw("#8fa3b5", 2 + drift, -4, 1, 2);
  draw("#8fa3b5", 5 - drift, -6, 1, 2);
}
