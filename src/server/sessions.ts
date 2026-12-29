import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { OpenSession } from "../shared/types.ts";
import { finiteNumber, isRecord, text } from "./guards.ts";

// Returns when a process started, in clock ticks since boot, or null when it is not running.
async function processStart(procDir: string, pid: number): Promise<string | null> {
  try {
    const stat = await readFile(join(procDir, String(pid), "stat"), "utf8");
    // The process name is in parentheses and can contain spaces, so fields are counted after it.
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    return fields[19] ?? null;
  } catch {
    return null;
  }
}

async function readSession(
  path: string,
  procDir: string,
): Promise<{ session: OpenSession; startedAt: number } | null> {
  let file: unknown;
  try {
    file = JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
  if (!isRecord(file) || file.kind !== "interactive") return null;
  const id = text(file.sessionId);
  const pid = finiteNumber(file.pid);
  if (id === "" || pid === null) return null;
  if ((await processStart(procDir, pid)) !== String(file.procStart)) return null;
  const folder = text(file.cwd);
  const startedAt = finiteNumber(file.startedAt) ?? 0;
  const status = file.status === "busy" || file.status === "waiting" ? file.status : "idle";
  return {
    startedAt,
    session: {
      id,
      name: text(file.name) || basename(folder) || "Claude Code",
      folder,
      status,
      statusAt: finiteNumber(file.statusUpdatedAt) ?? startedAt,
    },
  };
}

// Lists the interactive Claude Code sessions that are still running, oldest first.
// Returns null when the folder cannot be read.
export async function readOpenSessions(
  sessionsDir: string,
  procDir: string,
): Promise<OpenSession[] | null> {
  let names: string[];
  try {
    names = await readdir(sessionsDir);
  } catch {
    return null;
  }
  const paths = names
    .filter((name) => name.endsWith(".json"))
    .map((name) => join(sessionsDir, name));
  const found = await Promise.all(paths.map((path) => readSession(path, procDir)));
  return found
    .filter((entry) => entry !== null)
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((entry) => entry.session);
}
