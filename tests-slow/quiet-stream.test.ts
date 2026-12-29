import { expect, test } from "bun:test";
import { startServers } from "../src/server/server.ts";

test("a quiet stream outlives the default 10-second limit", async () => {
  const servers = startServers({ webPort: 0, intakePort: 0, webRoot: "/", heartbeatMs: 60_000 });
  const response = await fetch(`http://127.0.0.1:${servers.webPort}/events`);
  const reader = response.body?.getReader();
  await reader?.read();
  await Bun.sleep(15_000);
  const payload = { session_id: "s1", hook_event_name: "UserPromptSubmit" };
  servers.apply({ kind: "hook", at: Date.now(), payload });
  const next = await reader?.read();
  expect(new TextDecoder().decode(next?.value)).toContain("s1");
  await reader?.cancel();
  servers.stop();
}, 20_000);
