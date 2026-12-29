import { expect, test } from "bun:test";
import { moodOf } from "../src/web/mood.ts";
import { makeSession, makeWait, now } from "./make.ts";

const minute = 60_000;
const subagents = [{ id: "a", type: "x" }];

test("grows impatient while waiting", () => {
  const waiting = (ago: number) =>
    makeSession({ status: "waiting", subagents, waits: [makeWait({ since: now - ago })] });
  expect(moodOf(waiting(0), true, now)).toBe("wave");
  expect(moodOf(waiting(2 * minute), true, now)).toBe("waveOnDesk");
  expect(moodOf(waiting(5 * minute), true, now)).toBe("alarm");
});

test("uses the longest of several waits", () => {
  const waits = [makeWait({ since: now }), makeWait({ since: now - 3 * minute })];
  expect(moodOf(makeSession({ status: "waiting", waits }), true, now)).toBe("waveOnDesk");
});

test("raises a hand for a plain-text question and smokes after a failure", () => {
  expect(moodOf(makeSession({ status: "asking", subagents }), true, now)).toBe("raiseHand");
  expect(moodOf(makeSession({ status: "failed", subagents }), true, now)).toBe("smoke");
});

test("conducts subagents when there is floor, and juggles them when there is not", () => {
  expect(moodOf(makeSession({ subagents }), true, now)).toBe("conduct");
  expect(moodOf(makeSession({ subagents }), false, now)).toBe("juggle");
});

test.each([
  ["run", "type"],
  ["read", "read"],
  ["edit", "hammer"],
  ["web", "telescope"],
] as const)("acts out %s as %s", (activity, mood) => {
  expect(moodOf(makeSession({ activity }), true, now)).toBe(mood);
});

test("celebrates for 4 seconds, then rests", () => {
  const finished = (ago: number) => makeSession({ status: "finished", statusSince: now - ago });
  expect(moodOf(finished(3999), true, now)).toBe("celebrate");
  expect(moodOf(finished(4000), true, now)).toBe("rest");
  expect(moodOf(makeSession({ status: "idle" }), true, now)).toBe("rest");
});
