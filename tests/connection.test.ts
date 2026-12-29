import { expect, test } from "bun:test";
import { connectionStatus } from "../src/web/connection.ts";
import { now } from "./make.ts";

test("is lost after 45 seconds of silence", () => {
  expect(connectionStatus(now - 44_000, null, now)).toBe("live");
  expect(connectionStatus(now - 46_000, null, now)).toBe("lost");
});

test("is lost when an error lasts 5 seconds", () => {
  expect(connectionStatus(now - 6000, now - 4000, now)).toBe("live");
  expect(connectionStatus(now - 6000, now - 5000, now)).toBe("lost");
});
