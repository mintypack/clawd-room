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
  const scale = Math.max(1, fit);
  return {
    scale,
    portrait,
    width: Math.ceil(cssWidth / scale),
    height: Math.ceil(cssHeight / scale),
  };
}

function portraitLayout(count: number, { width, height }: Screen): Spot[] {
  const rows = Math.ceil(count / 2);
  const top = height * 0.36;
  const rowHeight = (height * 0.61) / rows;
  const unit = count === 1 ? 4 : rows < 3 ? 3 : 2;
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / 2);
    const isAlone = index === count - 1 && index % 2 === 0;
    const x = isAlone ? width / 2 : (width * (1 + 2 * (index % 2))) / 4;
    // A single row sits higher, which leaves floor below it for subagents.
    const y = rows === 1 ? height * 0.72 : top + (row + 1) * rowHeight - 36;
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

// Says whether subagents have room to run around below the desks.
export function hasFreeFloor(count: number, screen: Screen): boolean {
  return count <= (screen.portrait ? 2 : 4);
}
