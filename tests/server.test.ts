import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServers } from "../src/server/server.ts";
import type { StreamMessage } from "../src/shared/types.ts";

let webRoot: string;
let servers: ReturnType<typeof startServers>;

beforeEach(async () => {
  webRoot = await mkdtemp(join(tmpdir(), "clawd-web-"));
  await writeFile(join(webRoot, "index.html"), "<h1>Room</h1>");
  servers = startServers({ webPort: 0, intakePort: 0, webRoot, heartbeatMs: 50 });
});
afterEach(async () => {
  servers.stop();
  await rm(webRoot, { recursive: true });
});

const web = (path: string) => `http://127.0.0.1:${servers.webPort}${path}`;
const intake = (path: string) => `http://127.0.0.1:${servers.intakePort}${path}`;
const json = { "Content-Type": "application/json" };
const prompt = { session_id: "s1", cwd: "/a/shop", hook_event_name: "UserPromptSubmit" };
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(intake(path), {
    method: "POST",
    headers: { ...json, ...headers },
    body: JSON.stringify(body),
  });

// Sends a request with an exact Host header and path, which fetch would rewrite.
function rawStatus(port: number, path: string, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    request({ host: "127.0.0.1", port, path, headers: { Host: host } }, (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    })
      .on("error", reject)
      .end();
  });
}

async function openStream() {
  const response = await fetch(web("/events"));
  const reader = response.body?.getReader();
  if (!reader) throw new Error("the stream has no body");
  const decoder = new TextDecoder();
  let buffer = "";
  async function nextEvent(name: string): Promise<string> {
    for (;;) {
      const end = buffer.indexOf("\n\n");
      if (end >= 0) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const event = /^event: (.*)$/m.exec(block)?.[1] ?? "message";
        if (event === name) return /^data: (.*)$/m.exec(block)?.[1] ?? "";
        continue;
      }
      const { done, value } = await (reader as NonNullable<typeof reader>).read();
      if (done) throw new Error("the stream ended");
      buffer += decoder.decode(value);
    }
  }
  return {
    response,
    nextState: async () => JSON.parse(await nextEvent("message")) as StreamMessage,
    nextPing: () => nextEvent("ping"),
    close: () => reader.cancel(),
  };
}

test("sends the state on connect and again after an event", async () => {
  const stream = await openStream();
  expect(stream.response.headers.get("Content-Type")).toBe("text/event-stream");
  expect((await stream.nextState()).state.sessions).toEqual([]);
  expect((await post("/hook", prompt)).status).toBe(204);
  const message = await stream.nextState();
  expect(message.state.sessions).toMatchObject([{ id: "s1", status: "working" }]);
  expect(Math.abs(message.now - Date.now())).toBeLessThan(2000);
  await stream.close();
});

test("a later client receives the current state", async () => {
  await post("/hook", prompt);
  const stream = await openStream();
  expect((await stream.nextState()).state.sessions).toHaveLength(1);
  await stream.close();
});

test("accepts status line input", async () => {
  await post("/hook", prompt);
  const status = { session_id: "s1", context_window: { used_percentage: 40 } };
  expect((await post("/status", status)).status).toBe(204);
  const stream = await openStream();
  expect((await stream.nextState()).state.sessions[0]?.contextPercent).toBe(40);
  await stream.close();
});

test("sends heartbeats", async () => {
  const stream = await openStream();
  expect(await stream.nextPing()).toMatch(/^\d+$/);
  await stream.close();
});

test("the intake refuses browsers, other hosts, and bad bodies", async () => {
  expect((await post("/hook", prompt, { Origin: "https://evil.example" })).status).toBe(403);
  expect(await rawStatus(servers.intakePort, "/hook", "evil.example")).toBe(403);
  expect((await post("/hook", prompt, { "Content-Type": "text/plain" })).status).toBe(415);
  const broken = await fetch(intake("/hook"), { method: "POST", headers: json, body: "{" });
  expect(broken.status).toBe(400);
  expect((await post("/other", prompt)).status).toBe(404);
  expect((await fetch(intake("/hook"))).status).toBe(405);
});

test("the web listener only reads", async () => {
  expect(await (await fetch(web("/"))).text()).toBe("<h1>Room</h1>");
  expect((await fetch(web("/"), { method: "POST" })).status).toBe(405);
  expect((await fetch(web("/hook"))).status).toBe(404);
});

test("the web listener stays inside its folder and its own names", async () => {
  const port = servers.webPort;
  expect(await rawStatus(port, "/../../etc/passwd", "localhost")).toBe(404);
  expect(await rawStatus(port, "/..%2f..%2fetc%2fpasswd", "localhost")).toBe(404);
  expect(await rawStatus(port, "/%", "localhost")).toBe(404);
  expect(await rawStatus(port, "/", `localhost:${port}`)).toBe(200);
  expect(await rawStatus(port, "/", "pc.example.ts.net:8443")).toBe(200);
  expect(await rawStatus(port, "/", "evil.example")).toBe(403);
  expect(await rawStatus(port, "/", "evilts.net")).toBe(403);
});

test("both listeners are reachable only from this computer", () => {
  expect(servers.hostnames).toEqual(["127.0.0.1", "127.0.0.1"]);
});
