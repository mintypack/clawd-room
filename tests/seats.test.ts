import { expect, test } from "bun:test";
import { assignSeats } from "../src/web/seats.ts";
import { makeSession, now } from "./make.ts";

const hour = 3_600_000;
const sessions = (count: number) =>
  Array.from({ length: count }, (_, i) => makeSession({ id: `s${i + 1}` }));

test("seats sessions in order and keeps that order when statuses change", () => {
  const [a, b, c] = sessions(3) as [never, never, never];
  expect(assignSeats([], [a, b, c], now).desks).toEqual(["s1", "s2", "s3"]);
  expect(assignSeats(["s1", "s2", "s3"], [c, b, a], now).desks).toEqual(["s1", "s2", "s3"]);
});

test("removes the desk of a closed session", () => {
  const [a, , c] = sessions(3) as [never, never, never];
  expect(assignSeats(["s1", "s2", "s3"], [a, c], now)).toEqual({ desks: ["s1", "s3"], sofa: [] });
});

test("moves a session to the sofa after 2 idle hours", () => {
  const idle = (ago: number) => [makeSession({ status: "finished", lastActive: now - ago })];
  expect(assignSeats(["s1"], idle(2 * hour - 1), now).desks).toEqual(["s1"]);
  expect(assignSeats(["s1"], idle(2 * hour), now)).toEqual({ desks: [], sofa: ["s1"] });
});

test("never moves a waiting or working session to the sofa", () => {
  for (const status of ["waiting", "working"] as const) {
    const old = makeSession({ status, lastActive: now - 9 * hour });
    expect(assignSeats([], [old], now).desks).toEqual(["s1"]);
  }
});

test("gives out at most 6 desks", () => {
  const seats = assignSeats([], sessions(8), now);
  expect(seats.desks).toHaveLength(6);
  expect(seats.sofa).toEqual(["s7", "s8"]);
});

test("a waiting session takes the desk of the one idle longest", () => {
  const list = sessions(7).map((session, i) => ({
    ...session,
    status: i === 1 ? ("working" as const) : ("idle" as const),
    lastActive: now - (i === 1 ? 900 : i === 3 ? 500 : 100),
  }));
  const last = list[6];
  if (last) last.status = "waiting" as never;
  const seats = assignSeats(["s1", "s2", "s3", "s4", "s5", "s6"], list, now);
  expect(seats).toEqual({ desks: ["s1", "s2", "s3", "s7", "s5", "s6"], sofa: ["s4"] });
});
