import { expect, test } from "bun:test";
import { boardOf, bubbleOf, chooseBoard, usageOf } from "../src/web/words.ts";
import { makeSession, makeWait, now } from "./make.ts";

const hour = 3_600_000;
const week = 7 * 24 * hour;

test("describes a limit that will last", () => {
  const limit = { usedPercent: 58.4, resetsAt: now + 1.2 * hour };
  expect(usageOf("5-hour limit", limit, 5 * hour, now)).toEqual({
    used: "5-hour limit, 58% used",
    outlook: "on pace, resets in 1h 12m",
    percent: 58.4,
    level: "good",
  });
});

test("warns when a limit will run out", () => {
  const usage = usageOf(
    "5-hour limit",
    { usedPercent: 80, resetsAt: now + 2.5 * hour },
    5 * hour,
    now,
  );
  expect(usage.level).toBe("low");
  expect(usage.outlook).toMatch(/^runs out around \d{1,2}:\d{2}.*, resets in 2h 30m$/);
});

test("names the day when the reset is far away", () => {
  const limit = { usedPercent: 10, resetsAt: now + 3 * 24 * hour };
  expect(usageOf("Weekly limit", limit, week, now).outlook).toMatch(
    /^on pace, resets [A-Z][a-z]+day$/,
  );
});

test("handles a used up, reset, and brand new limit", () => {
  const outlook = (usedPercent: number, left: number) =>
    usageOf("5-hour limit", { usedPercent, resetsAt: now + left }, 5 * hour, now);
  expect(outlook(100, 10 * 60_000)).toMatchObject({
    outlook: "used up, resets in 10m",
    level: "out",
  });
  expect(outlook(80, -5)).toMatchObject({ used: "5-hour limit", outlook: "reset", percent: 0 });
  expect(outlook(2, 4.9 * hour).outlook).toBe("resets in 4h 54m");
});

test("the bubble shows what matters most", () => {
  const waits = [makeWait({ title: "Run a command?", detail: "rm x" })];
  expect(bubbleOf(makeSession({ status: "waiting", waits }))).toBe("Run a command?");
  expect(bubbleOf(makeSession({ status: "asking", asking: "A or B?" }))).toBe("A or B?");
  const subagents = [
    { id: "a", type: "x" },
    { id: "b", type: "x" },
  ];
  expect(bubbleOf(makeSession({ subagents, line: "Thinking" }))).toBe("2 subagents are working");
  expect(bubbleOf(makeSession({ line: "Reading a.ts" }))).toBe("Reading a.ts");
});

test("the whiteboard skips finished tasks when there are too many", () => {
  const tasks = Array.from({ length: 7 }, (_, i) => ({
    id: String(i),
    subject: `Task ${i}`,
    done: i < 4,
  }));
  const board = boardOf(makeSession({ tasks }), 4);
  expect(board.title).toBe("shop tasks");
  expect(board.items.map((item) => [item.text, item.state])).toEqual([
    ["Task 3", "done"],
    ["Task 4", "now"],
    ["Task 5", "next"],
    ["Task 6", "next"],
  ]);
});

test("the whiteboard shows recent actions when there are no tasks", () => {
  const actions = [
    { at: 2, text: "Reading b" },
    { at: 1, text: "Reading a" },
  ];
  expect(boardOf(makeSession({ actions }), 4)).toEqual({
    title: "shop lately",
    items: [
      { text: "Reading b", state: "plain" },
      { text: "Reading a", state: "plain" },
    ],
  });
});

test("the whiteboard follows the tapped session, or else the latest active one", () => {
  const a = makeSession({ id: "a", lastActive: 1 });
  const b = makeSession({ id: "b", lastActive: 2 });
  expect(chooseBoard([a, b], null)?.id).toBe("b");
  expect(chooseBoard([a, b], "a")?.id).toBe("a");
  expect(chooseBoard([a, b], "gone")?.id).toBe("b");
  expect(chooseBoard([], null)).toBeNull();
});
