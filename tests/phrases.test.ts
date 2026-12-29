import { expect, test } from "bun:test";
import { describeTool } from "../src/server/phrases.ts";

test.each([
  [
    "Bash",
    { command: "npm test", description: "Run the login tests" },
    "run",
    "Run the login tests",
  ],
  ["Bash", { command: "npm test" }, "run", "Running a command"],
  ["Edit", { file_path: "/a/b/login.ts" }, "edit", "Editing login.ts"],
  ["Write", { file_path: "C:\\a\\login.ts" }, "edit", "Writing login.ts"],
  ["NotebookEdit", { notebook_path: "/a/x.ipynb" }, "edit", "Editing x.ipynb"],
  ["Read", { file_path: "/a/b/login.ts" }, "read", "Reading login.ts"],
  ["Read", {}, "read", "Reading a file"],
  ["Grep", {}, "read", "Searching the code"],
  ["Glob", {}, "read", "Searching the code"],
  ["WebSearch", {}, "web", "Searching the web"],
  ["WebFetch", {}, "web", "Reading a web page"],
  ["mcp__claude-in-chrome__navigate", {}, "web", "Using the browser"],
  ["mcp__context7__query-docs", {}, "run", "Using context7"],
  ["Agent", { description: "Check the docs" }, "run", "Starting a subagent: Check the docs"],
  ["Skill", {}, "read", "Reading a skill"],
  ["SomethingNew", null, "run", "Using SomethingNew"],
] as const)("describes %s with %j", (name, input, activity, line) => {
  expect(describeTool(name, input)).toEqual({ activity, line });
});
