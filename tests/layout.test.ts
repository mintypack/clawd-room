import { describe, expect, test } from "bun:test";
import { deskWidth, fitScreen, layout, sofaWidth } from "../src/web/layout.ts";

test.each([
  [1280, 800, 3, false],
  [1920, 1080, 4, false],
  [800, 1280, 3, true],
  [390, 844, 2, true],
  [640, 750, 2, true],
  [630, 660, 2, true],
  [420, 750, 2, true],
  [800, 620, 2, false],
])("%i x %i uses whole pixels at scale %i", (width, height, scale, portrait) => {
  expect(fitScreen(width, height)).toEqual({
    scale,
    portrait,
    width: Math.ceil(width / scale),
    height: Math.ceil(height / scale),
  });
});

test("a tiny window still has a scale of at least 1", () => {
  expect(fitScreen(100, 80).scale).toBe(1);
});

describe.each([
  [1280, 800],
  [1920, 1080],
  [800, 1280],
  [390, 844],
  [640, 750],
  [630, 660],
  [420, 750],
  [800, 620],
])("%i x %i", (width, height) => {
  const screen = fitScreen(width, height);
  const right = screen.portrait ? screen.width : screen.width - sofaWidth;

  test.each([0, 1, 2, 3, 4, 5, 6])("%i desks fit without overlapping", (count) => {
    const spots = layout(count, screen);
    expect(spots).toHaveLength(count);
    for (const [index, spot] of spots.entries()) {
      const half = deskWidth(spot.unit) / 2;
      expect(spot.x - half).toBeGreaterThanOrEqual(0);
      expect(spot.x + half).toBeLessThanOrEqual(right);
      expect(spot.y + 8 * spot.unit).toBeLessThanOrEqual(screen.height);
      for (const other of spots.slice(index + 1)) {
        const isApart =
          Math.abs(spot.x - other.x) >= (deskWidth(spot.unit) + deskWidth(other.unit)) / 2 ||
          Math.abs(spot.y - other.y) >= 20 * Math.min(spot.unit, other.unit);
        expect(isApart).toBe(true);
      }
    }
  });
});

test("fewer desks are drawn larger", () => {
  const screen = fitScreen(1280, 800);
  const units = [1, 2, 3, 4].map((count) => layout(count, screen)[0]?.unit);
  expect(units).toEqual([5, 4, 3, 3]);
  expect(layout(6, screen).map((spot) => spot.unit)).toEqual([3, 3, 3, 2, 2, 2]);
});

test("portrait puts at most two desks in a row", () => {
  const rows = new Map<number, number>();
  for (const spot of layout(5, fitScreen(800, 1280))) rows.set(spot.y, (rows.get(spot.y) ?? 0) + 1);
  expect([...rows.values()]).toEqual([2, 2, 1]);
});

test("half of a landscape tablet fits three desks in a row", () => {
  const screen = fitScreen(640, 750);
  const rowsOf = (count: number) => new Set(layout(count, screen).map((spot) => spot.y)).size;
  expect([1, 2, 3, 4, 5, 6].map(rowsOf)).toEqual([1, 1, 1, 2, 2, 2]);
  expect(layout(6, screen).every((spot) => spot.unit === 3)).toBe(true);
});
