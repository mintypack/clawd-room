import { expect, test } from "bun:test";
import { Chimes, chooseAlert } from "../src/web/alert.ts";
import { makeSession, makeWait, now } from "./make.ts";

const waiting = (id: string, ago: number) =>
  makeSession({ id, status: "waiting", waits: [makeWait({ id: `w-${id}`, since: now - ago })] });
const asking = (at: number) =>
  makeSession({ id: "q", status: "asking", asking: "A or B?", statusSince: at });

test("shows the longest wait first and counts the others", () => {
  const alert = chooseAlert([waiting("a", 10), waiting("b", 90), waiting("c", 50)], new Set());
  expect(alert).toMatchObject({ session: { id: "b" }, wait: { id: "w-b" }, others: 2 });
});

test("dismissing hides only that wait", () => {
  const sessions = [waiting("a", 10), waiting("b", 90)];
  expect(chooseAlert(sessions, new Set(["w-b"]))).toMatchObject({ wait: { id: "w-a" }, others: 0 });
  expect(chooseAlert(sessions, new Set(["w-a", "w-b"]))).toBeNull();
});

test("a plain-text question never fills the screen", () => {
  expect(chooseAlert([asking(now)], new Set())).toBeNull();
});

test("each wait chimes once", () => {
  const chimes = new Chimes();
  expect(chimes.next([])).toBeNull();
  expect(chimes.next([waiting("a", 10)])).toBe("alert");
  expect(chimes.next([waiting("a", 10)])).toBeNull();
  expect(chimes.next([waiting("a", 10), waiting("b", 0)])).toBe("alert");
});

test("each plain-text question chimes softly once", () => {
  const chimes = new Chimes();
  chimes.next([]);
  expect(chimes.next([asking(now)])).toBe("soft");
  expect(chimes.next([asking(now)])).toBeNull();
  expect(chimes.next([asking(now + 5000)])).toBe("soft");
});

test("a wait is louder than a plain-text question that arrives with it", () => {
  const chimes = new Chimes();
  chimes.next([]);
  expect(chimes.next([asking(now), waiting("a", 0)])).toBe("alert");
  expect(chimes.next([asking(now), waiting("a", 0)])).toBeNull();
});

test("on opening the page, only open waits chime", () => {
  expect(new Chimes().next([asking(now)])).toBeNull();
  expect(new Chimes().next([waiting("a", 10)])).toBe("alert");
});
