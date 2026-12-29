import type { Activity } from "../shared/types.ts";
import { isRecord, text } from "./guards.ts";

interface Description {
  activity: Activity;
  line: string;
}

function fileName(input: Record<string, unknown>): string {
  const path = text(input.file_path) || text(input.notebook_path);
  return path.split(/[\\/]/).at(-1) || "a file";
}

// Turns a tool call into what Clawd acts out and one short line about it.
export function describeTool(name: string, rawInput: unknown): Description {
  const input = isRecord(rawInput) ? rawInput : {};
  switch (name) {
    case "Bash":
      return { activity: "run", line: text(input.description) || "Running a command" };
    case "Edit":
    case "NotebookEdit":
      return { activity: "edit", line: `Editing ${fileName(input)}` };
    case "Write":
      return { activity: "edit", line: `Writing ${fileName(input)}` };
    case "Read":
      return { activity: "read", line: `Reading ${fileName(input)}` };
    case "Grep":
    case "Glob":
      return { activity: "read", line: "Searching the code" };
    case "Skill":
      return { activity: "read", line: "Reading a skill" };
    case "WebSearch":
      return { activity: "web", line: "Searching the web" };
    case "WebFetch":
      return { activity: "web", line: "Reading a web page" };
    case "Agent":
      return {
        activity: "run",
        line: `Starting a subagent: ${text(input.description) || "helping out"}`,
      };
  }
  const server = /^mcp__(.+?)__/.exec(name)?.[1];
  if (server === "claude-in-chrome") return { activity: "web", line: "Using the browser" };
  return { activity: "run", line: `Using ${server ?? name}` };
}
