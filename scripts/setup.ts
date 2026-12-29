import { copyFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { isRecord } from "../src/server/guards.ts";
import { hookEvents } from "../src/server/reduce.ts";

type Settings = Record<string, unknown>;

const address = "http://127.0.0.1:4311";
// Runs in the background and stays quiet, so Claude Code never waits for the room.
const hook = {
  type: "command",
  command: `curl -s --max-time 1 -H 'Content-Type: application/json' --data-binary @- ${address}/hook >/dev/null 2>&1 || true`,
  async: true,
  timeout: 5,
};

function readHooks(settings: unknown): { settings: Settings; hooks: Record<string, unknown[]> } {
  if (!isRecord(settings)) throw new Error("The settings file does not hold a JSON object");
  const found = settings.hooks ?? {};
  if (!isRecord(found)) throw new Error('"hooks" in the settings file is not an object');
  const hooks: Record<string, unknown[]> = {};
  for (const [event, groups] of Object.entries(found)) {
    if (!Array.isArray(groups)) throw new Error(`The ${event} hooks are not a list`);
    hooks[event] = groups;
  }
  return { settings, hooks };
}

function isOurs(entry: unknown): boolean {
  return isRecord(entry) && typeof entry.command === "string" && entry.command.includes(address);
}

// Takes the room's hooks out of the settings and leaves everything else alone.
export function removeHooks(input: unknown): Settings {
  const { settings, hooks } = readHooks(input);
  const kept: Record<string, unknown[]> = {};
  for (const [event, groups] of Object.entries(hooks)) {
    const others = groups.flatMap((group) => {
      if (!isRecord(group) || !Array.isArray(group.hooks) || !group.hooks.some(isOurs)) {
        return [group];
      }
      const rest = group.hooks.filter((entry) => !isOurs(entry));
      return rest.length > 0 ? [{ ...group, hooks: rest }] : [];
    });
    if (others.length > 0 || groups.length === 0) kept[event] = others;
  }
  if (Object.keys(kept).length > 0) return { ...settings, hooks: kept };
  const { hooks: _, ...rest } = settings;
  return rest;
}

// Adds the room's hooks next to any that are already there.
export function addHooks(input: unknown): Settings {
  const { settings, hooks } = readHooks(removeHooks(input));
  const added = { ...hooks };
  for (const event of hookEvents) added[event] = [...(added[event] ?? []), { hooks: [hook] }];
  return { ...settings, hooks: added };
}

async function diff(path: string, after: string): Promise<string> {
  const child = Bun.spawn(["diff", "-u", path, "-"], { stdin: Buffer.from(after) });
  return new Response(child.stdout).text();
}

// Runs one setup command on a settings file and returns what to tell the user.
export async function runSetup(command: string, path: string): Promise<string> {
  if (command !== "preview" && command !== "apply" && command !== "remove") {
    throw new Error("Use one of: preview, apply, remove");
  }
  const before = await Bun.file(path).text();
  const settings: unknown = JSON.parse(before);
  const next = command === "remove" ? removeHooks(settings) : addHooks(settings);
  const after = `${JSON.stringify(next, null, 2)}\n`;
  if (after === before) return "Nothing to change.";
  if (command === "preview") return diff(path, after);
  const backup = `${path}.backup-${new Date().toISOString().replaceAll(":", "-")}`;
  await copyFile(path, backup);
  await Bun.write(path, after);
  return `Updated ${path}\nThe old version is in ${backup}`;
}

if (import.meta.main) {
  try {
    const path = join(homedir(), ".claude", "settings.json");
    console.log(await runSetup(Bun.argv[2] ?? "", path));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
