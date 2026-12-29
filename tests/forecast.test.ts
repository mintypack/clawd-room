import { expect, test } from "bun:test";
import { Clock, elapsedText, forecast } from "../src/web/forecast.ts";
import { now } from "./make.ts";

const minute = 60_000;
const window = 300 * minute;
const limit = (usedPercent: number, minutesLeft: number) => ({
  usedPercent,
  resetsAt: now + minutesLeft * minute,
});

test("hides the forecast early in a window", () => {
  expect(forecast(limit(20, 271), window, now)).toEqual({ kind: "hidden" });
  expect(forecast(limit(5, 269), window, now)).toEqual({ kind: "lasts" });
});

test("half used at half time lasts", () => {
  expect(forecast(limit(50, 150), window, now)).toEqual({ kind: "lasts" });
  expect(forecast(limit(0, 150), window, now)).toEqual({ kind: "lasts" });
});

test("80% used at half time runs out 37.5 minutes later", () => {
  const at = now + 37.5 * minute;
  expect(forecast(limit(80, 150), window, now)).toEqual({ kind: "runsOut", at });
});

test("says when a limit is used up or has already reset", () => {
  expect(forecast(limit(100, 150), window, now)).toEqual({ kind: "usedUp" });
  expect(forecast(limit(80, 0), window, now)).toEqual({ kind: "reset" });
});

test.each([
  [-5000, "just now"],
  [9000, "just now"],
  [40_000, "40 sec"],
  [2 * minute + 5000, "2 min"],
  [185 * minute, "3 hr"],
  [50 * 60 * minute, "2 days"],
])("%i ms reads as %s", (elapsed, words) => {
  expect(elapsedText(now - elapsed, now)).toBe(words);
});

test("times are right when the tablet clock is 5 minutes ahead", () => {
  const clock = new Clock();
  const tablet = now + 5 * minute;
  clock.sync(now, tablet);
  expect(elapsedText(now - 2 * minute, clock.now(tablet))).toBe("2 min");
  expect(clock.now(tablet + 1000)).toBe(now + 1000);
});
