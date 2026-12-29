import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readOpenSessions } from "../src/server/sessions.ts";

let root: string;
let sessionsDir: string;
let procDir: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "clawd-room-"));
  sessionsDir = join(root, "sessions");
  procDir = join(root, "proc");
  await mkdir(sessionsDir);
  await mkdir(procDir);
});
afterEach(() => rm(root, { recursive: true }));

async function addSession(pid: number, fields: object = {}): Promise<void> {
  const session = {
    pid,
    sessionId: `session-${pid}`,
    cwd: "/home/user/shop",
    procStart: "777",
    kind: "interactive",
    name: "shop work",
    status: "busy",
    statusUpdatedAt: 123,
    ...fields,
  };
  await writeFile(join(sessionsDir, `${pid}.json`), JSON.stringify(session));
}

async function addProcess(pid: number, startTime: string): Promise<void> {
  const before = Array.from({ length: 18 }, (_, i) => i).join(" ");
  await mkdir(join(procDir, String(pid)));
  await writeFile(
    join(procDir, String(pid), "stat"),
    `${pid} (my (odd) app) S ${before} ${startTime} 0 0\n`,
  );
}

const ids = async () =>
  (await readOpenSessions(sessionsDir, procDir))?.map((session) => session.id);

test("reads a running interactive session", async () => {
  await addSession(1);
  await addProcess(1, "777");
  expect(await readOpenSessions(sessionsDir, procDir)).toEqual([
    {
      id: "session-1",
      name: "shop work",
      folder: "/home/user/shop",
      status: "busy",
      statusAt: 123,
    },
  ]);
});

test("skips a session whose process is gone", async () => {
  await addSession(1);
  expect(await ids()).toEqual([]);
});

test("skips a session whose process id now belongs to something else", async () => {
  await addSession(1);
  await addProcess(1, "888");
  expect(await ids()).toEqual([]);
});

test("skips sessions that are not interactive", async () => {
  await addSession(1, { kind: "job" });
  await addProcess(1, "777");
  expect(await ids()).toEqual([]);
});

test("skips a half-written file and keeps the rest", async () => {
  await writeFile(join(sessionsDir, "1.json"), '{"pid": 1, "sess');
  await writeFile(join(sessionsDir, "2.key"), "secret");
  await addSession(3);
  await addProcess(3, "777");
  expect(await ids()).toEqual(["session-3"]);
});

test("fills in a missing name and status", async () => {
  await addSession(1, {
    name: undefined,
    status: undefined,
    statusUpdatedAt: undefined,
    startedAt: 50,
  });
  await addProcess(1, "777");
  expect(await readOpenSessions(sessionsDir, procDir)).toMatchObject([
    { name: "shop", status: "idle", statusAt: 50 },
  ]);
});

test("lists sessions from oldest to newest", async () => {
  await addSession(9, { startedAt: 1 });
  await addSession(10, { startedAt: 2 });
  await addProcess(9, "777");
  await addProcess(10, "777");
  expect(await ids()).toEqual(["session-9", "session-10"]);
});

test("returns null when the folder cannot be read", async () => {
  expect(await readOpenSessions(join(root, "missing"), procDir)).toBeNull();
});
