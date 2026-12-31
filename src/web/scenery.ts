import { hasOneRow, isShort, portraitWall, sofaWidth } from "./layout.ts";
import type { View } from "./view.ts";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Fill = (color: string, x: number, y: number, width: number, height: number) => void;

const wood = "#e0b27a";
const phoneWidth = 600;

// Phones and short portrait screens have no room for the window and the shelf.
const isSmall = ({ screen }: View) =>
  isShort(screen) || (screen.portrait && screen.width * screen.scale < phoneWidth);

export function floorTop({ screen, desks }: View): number {
  if (screen.portrait && !hasOneRow(desks.length, screen)) return portraitWall(screen);
  if (screen.portrait) return Math.round(screen.height * 0.6);
  return Math.round(screen.height * (desks.length > 4 ? 0.43 : 0.6));
}

export function boardBox(view: View): Box {
  const { width, portrait } = view.screen;
  if (!portrait) {
    return { x: Math.round(width * 0.65), y: 32, width: Math.round(width * 0.33), height: 52 };
  }
  const y = isSmall(view) ? 72 : 88;
  return { x: 10, y, width: width - 20, height: portraitWall(view.screen) - y - 14 };
}

// Portrait screens have no sofa unless the room is empty.
export function sofaBox(view: View): Box | null {
  const { width, portrait } = view.screen;
  const isEmpty = view.desks.length === 0;
  if (portrait && !isEmpty) return null;
  const x = isEmpty ? Math.round(width / 2) - 31 : width - sofaWidth + 6;
  const y = floorTop(view) + (view.desks.length > 4 ? 14 : -8);
  return { x, y: isEmpty ? y + 20 : y, width: 62, height: 26 };
}

function drawWindow(fill: Fill, box: Box, time: number, hour: number): void {
  const { x, y, width, height } = box;
  const isNight = hour < 6 || hour >= 19;
  const isDusk = !isNight && (hour < 8 || hour >= 17);
  fill(wood, x - 3, y - 3, width + 6, height + 6);
  fill(isNight ? "#17273c" : isDusk ? "#e39a7c" : "#8ecbea", x, y, width, height);
  if (isNight) {
    for (let star = 0; star < 18; star++) {
      if ((Math.floor(time / 700) + star) % 7 === 0) continue;
      fill("#f6efe2", x + ((star * 47) % width), y + 2 + ((star * 13) % 24), 1, 1);
    }
  } else {
    for (const cloud of [0, 1]) {
      const drift = (time / 300 + cloud * 60) % Math.max(1, width - 22);
      fill("#f6efe2", x + drift, y + 9 + cloud * 9, 20, 4);
      fill("#f6efe2", x + drift + 5, y + 6 + cloud * 9, 10, 3);
    }
  }
  const light = isNight ? "#f6efe2" : "#ffd24a";
  fill(light, x + width - 20, y + 5, 6, 10);
  fill(light, x + width - 22, y + 7, 10, 6);
  for (let index = 0; index * 13 + 11 <= width; index++) {
    const tall = 7 + ((index * 7) % 14);
    fill(isNight ? "#2b435b" : "#5f7f99", x + index * 13, y + height - tall, 11, tall);
    if (isNight) fill("#ffd24a", x + index * 13 + 3, y + height + 2 - tall, 1, 2);
  }
  fill(wood, x + width / 2 - 1, y, 2, height);
}

function drawShelf(fill: Fill, width: number): void {
  const x = 10;
  fill(wood, x, 80, width, 3);
  const books = ["#8fd6b4", "#ffd24a", "#dd7a56", "#7cc7ff", "#f6efe2"];
  for (const [index, color] of books.entries()) {
    const gap = (index % 3) * 2;
    fill(color, x + 4 + index * 5, 66 + gap, 4, 14 - gap);
  }
  fill("#dd7a56", x + 42, 73, 9, 7);
  fill("#8fd6b4", x + 44, 64, 2, 9);
  fill("#8fd6b4", x + 47, 62, 2, 11);
}

function drawSofa(fill: Fill, { x, y }: Box): void {
  fill("#4f8a7c", x, y, 62, 20);
  fill("#3f7266", x, y + 14, 62, 12);
  fill("#5fa090", x - 4, y + 7, 8, 19);
  fill("#5fa090", x + 58, y + 7, 8, 19);
}

// Draws the walls, the floor, and everything in the room that is not a desk.
export function drawScenery(fill: Fill, view: View, time: number): void {
  const { width, height, portrait } = view.screen;
  const floor = floorTop(view);
  fill("#35506b", 0, 0, width, floor);
  fill("#263a52", 0, floor - 4, width, 4);
  fill("#5b4a63", 0, floor, width, height - floor);
  for (let y = floor + 11; y < height; y += 12) fill("#523f5a", 0, y, width, 1);

  if (!isSmall(view)) {
    const window = portrait
      ? { x: Math.round(width * 0.42), y: 46, width: Math.round(width * 0.53), height: 32 }
      : { x: Math.round(width * 0.27), y: 35, width: Math.round(width * 0.32), height: 46 };
    drawWindow(fill, window, time, new Date(view.now).getHours());
    drawShelf(fill, Math.max(54, Math.round(width * 0.19)));
  }
  const board = boardBox(view);
  fill(wood, board.x - 3, board.y - 3, board.width + 6, board.height + 6);
  fill("#f6efe2", board.x, board.y, board.width, board.height);
  const sofa = sofaBox(view);
  if (sofa) drawSofa(fill, sofa);
}
