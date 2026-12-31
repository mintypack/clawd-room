// Sizes and positions are in art pixels. One art pixel covers `scale` CSS pixels each way.
export interface Screen {
  scale: number;
  width: number;
  height: number;
  portrait: boolean;
}

// The center of a desk's front edge, and the size of one sprite pixel there.
export interface Spot {
  x: number;
  y: number;
  unit: number;
}

export const sofaWidth = 78;
export const deskWidth = (unit: number) => (68 * unit) / 3;

export function fitScreen(cssWidth: number, cssHeight: number): Screen {
  const portrait = cssHeight > cssWidth;
  const fit = portrait
    ? Math.floor(Math.min(cssWidth / 195, cssHeight / 400))
    : Math.min(Math.round(cssHeight / 250), Math.floor(cssWidth / 400));
  // Below scale 2 the text no longer fits around the art.
  const smallest = portrait && cssWidth >= 390 && cssHeight >= 600 ? 2 : 1;
  const scale = Math.max(smallest, fit);
  return {
    scale,
    portrait,
    width: Math.ceil(cssWidth / scale),
    height: Math.ceil(cssHeight / scale),
  };
}

// Half of a landscape tablet is a portrait screen with little height.
export const isShort = ({ portrait, height }: Screen) => portrait && height < 400;

// Four desks look better as two rows of two.
function portraitColumns(count: number, { width }: Screen): number {
  return width >= 300 && count !== 4 ? 3 : 2;
}

// How far down the wall reaches when a portrait screen has several rows of desks.
export function portraitWall(screen: Screen): number {
  return Math.round(Math.max(screen.height * 0.36, isShort(screen) ? 130 : 0));
}

// With a single row, subagents have room to run around below the desks.
export function hasOneRow(count: number, screen: Screen): boolean {
  return count <= (screen.portrait ? portraitColumns(count, screen) : 4);
}

function portraitLayout(count: number, screen: Screen): Spot[] {
  const { width, height } = screen;
  const columns = portraitColumns(count, screen);
  const rows = Math.ceil(count / columns);
  const top = portraitWall(screen);
  const rowHeight = (height * 0.97 - top) / rows;
  const isTight = rows > 2 || (rows === 2 && height < 350);
  const unit = count === 1 ? 4 : isTight ? 2 : 3;
  // Text is larger next to the art on a short screen, so names need more room below the desk.
  const below = isShort(screen) && unit === 3 ? 60 : 36;
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const inRow = Math.min(columns, count - row * columns);
    const x = (width * (0.5 + (index % columns))) / inRow;
    // A single row sits higher, which leaves floor below it for subagents.
    const y = rows === 1 ? height * 0.72 : top + (row + 1) * rowHeight - below;
    return { x: Math.round(x), y: Math.round(y), unit };
  });
}

export function layout(count: number, screen: Screen): Spot[] {
  if (screen.portrait) return portraitLayout(count, screen);
  const area = screen.width - sofaWidth;
  const row = (length: number, height: number, unit: number): Spot[] =>
    Array.from({ length }, (_, index) => ({
      x: Math.round((area * (index + 0.5)) / length),
      y: Math.round(screen.height * height),
      unit,
    }));
  if (count > 4) return [...row(3, 0.82, 3), ...row(count - 3, 0.47, 2)];
  return row(count, 0.7, count === 1 ? 5 : count === 2 ? 4 : 3);
}
