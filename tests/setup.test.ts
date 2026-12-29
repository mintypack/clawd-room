import { expect, test } from "bun:test";
import { mkdtemp, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addHooks, removeHooks, runSetup } from "../scripts/setup.ts";
import { hookEvents } from "../src/server/reduce.ts";

const worktreeHook = { hooks: [{ type: "command", command: "~/.claude/hooks/worktree.sh" }] };
const stopHook = { hooks: [{ type: "command", command: "notify-send done" }] };
const settings = {
  model: "opus",
  hooks: { WorktreeCreate: [worktreeHook], Stop: [stopHook] },
  statusLine: { type: "command", command: "status.sh" },
};

async function makeFile(content: string): Promise<string> {
  const path = join(await mkdtemp(join(tmpdir(), "clawd-setup-")), "settings.json");
  await Bun.write(path, content);
  return path;
}

test("adds a background hook for every event the room uses", () => {
  const { hooks } = addHooks({}) as { hooks: Record<string, unknown[]> };
  expect(Object.keys(hooks).sort()).toEqual([...hookEvents].sort());
  expect(hooks.PermissionRequest).toMatchObject([{ hooks: [{ type: "command", async: true }] }]);
});

test("keeps other settings and other hooks", () => {
  const added = addHooks(settings) as typeof settings;
  expect(added.hooks.WorktreeCreate).toEqual([worktreeHook]);
  expect(added.hooks.Stop).toHaveLength(2);
  expect(added.hooks.Stop[0]).toEqual(stopHook);
  expect(added.statusLine).toEqual(settings.statusLine);
  expect(added.model).toBe("opus");
});

test("adding twice changes nothing", () => {
  expect(addHooks(addHooks(settings))).toEqual(addHooks(settings));
});

test("removing gives back the original settings", () => {
  expect(removeHooks(addHooks(settings))).toEqual(settings);
  expect(removeHooks(addHooks({ model: "opus" }))).toEqual({ model: "opus" });
});

test("preview shows the change without making it", async () => {
  const before = `${JSON.stringify(settings, null, 2)}\n`;
  const path = await makeFile(before);
  expect(await runSetup("preview", path)).toContain("127.0.0.1:4311");
  expect(await Bun.file(path).text()).toBe(before);
  expect(await readdir(join(path, ".."))).toEqual(["settings.json"]);
});

test("apply backs up the file, and remove restores it", async () => {
  const before = `${JSON.stringify(settings, null, 2)}\n`;
  const path = await makeFile(before);
  await runSetup("apply", path);
  const backup = (await readdir(join(path, ".."))).find((name) => name.includes("backup"));
  expect(await Bun.file(join(path, "..", backup ?? "")).text()).toBe(before);
  expect((await stat(join(path, "..", backup ?? ""))).mode).toBe((await stat(path)).mode);
  await runSetup("remove", path);
  expect(await Bun.file(path).text()).toBe(before);
});

test("stops without writing when the settings are not valid", async () => {
  for (const content of ["{ broken", "[]", '{"hooks":[]}', '{"hooks":{"Stop":{}}}']) {
    const path = await makeFile(content);
    expect(runSetup("apply", path)).rejects.toThrow();
    expect(await Bun.file(path).text()).toBe(content);
    expect(await readdir(join(path, ".."))).toEqual(["settings.json"]);
  }
});
