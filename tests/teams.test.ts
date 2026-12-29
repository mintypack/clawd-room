import { expect, test } from "bun:test";
import { TeamColors } from "../src/web/teams.ts";

test("folders get different colors until the colors run out", () => {
  const teams = new TeamColors();
  const colors = Array.from({ length: 8 }, (_, i) => teams.colorOf(`/code/project-${i}`));
  expect(new Set(colors).size).toBe(8);
  expect(teams.colorOf("/code/project-9")).toStartWith("#");
});

test("a folder keeps its color", () => {
  const teams = new TeamColors();
  const first = teams.colorOf("/code/api");
  teams.colorOf("/code/web");
  expect(teams.colorOf("/code/api")).toBe(first);
});
