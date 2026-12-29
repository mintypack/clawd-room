import { join, sep } from "node:path";
import type { StreamMessage } from "../shared/types.ts";
import { emptyState, type Input, reduce, type ServerState } from "./reduce.ts";

interface Options {
  webPort: number;
  intakePort: number;
  webRoot: string;
  heartbeatMs: number;
}

const loopback = "127.0.0.1";
const encoder = new TextEncoder();
const plain = (status: number) => new Response(null, { status });

const pageHeaders = {
  "Cache-Control": "no-cache",
  "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
};

// Refuses names a hostile web page could point at this computer.
function isAllowedWebHost(host: string): boolean {
  const name = host.replace(/:\d+$/, "").toLowerCase();
  return name === "localhost" || name === loopback || name.endsWith(".ts.net");
}

async function serveFile(webRoot: string, pathname: string): Promise<Response> {
  let path: string;
  try {
    path = join(webRoot, decodeURIComponent(pathname === "/" ? "/index.html" : pathname));
  } catch {
    return plain(404);
  }
  if (!path.startsWith(webRoot + sep)) return plain(404);
  const file = Bun.file(path);
  return (await file.exists()) ? new Response(file, { headers: pageHeaders }) : plain(404);
}

// Starts the page server and the event intake. Both listen on this computer only.
export function startServers({ webPort, intakePort, webRoot, heartbeatMs }: Options) {
  let state: ServerState = emptyState;
  const clients = new Set<ReadableStreamDefaultController<Uint8Array>>();

  const stateEvent = () => {
    const message: StreamMessage = { now: Date.now(), state };
    return encoder.encode(`data: ${JSON.stringify(message)}\n\n`);
  };

  function send(event: Uint8Array): void {
    for (const client of clients) {
      try {
        client.enqueue(event);
      } catch {
        clients.delete(client);
      }
    }
  }

  function apply(input: Input): void {
    const next = reduce(state, input);
    if (next === state) return;
    state = next;
    send(stateEvent());
  }

  function openStream(): Response {
    let client: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        client = controller;
        clients.add(client);
        client.enqueue(stateEvent());
      },
      cancel() {
        clients.delete(client);
      },
    });
    return new Response(body, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" },
    });
  }

  const web = Bun.serve({
    hostname: loopback,
    port: webPort,
    fetch(request, server) {
      if (!isAllowedWebHost(request.headers.get("Host") ?? "")) return plain(403);
      if (request.method !== "GET" && request.method !== "HEAD") return plain(405);
      const { pathname } = new URL(request.url);
      if (pathname !== "/events") return serveFile(webRoot, pathname);
      server.timeout(request, 0);
      return openStream();
    },
  });

  const intake = Bun.serve({
    hostname: loopback,
    port: intakePort,
    async fetch(request, server) {
      const isLocal = request.headers.get("Host") === `${loopback}:${server.port}`;
      if (!isLocal || request.headers.has("Origin")) return plain(403);
      const { pathname } = new URL(request.url);
      if (pathname !== "/hook" && pathname !== "/status") return plain(404);
      if (request.method !== "POST") return plain(405);
      if (!request.headers.get("Content-Type")?.startsWith("application/json")) return plain(415);
      const at = Date.now();
      let payload: unknown;
      try {
        payload = await request.json();
      } catch {
        return plain(400);
      }
      apply({ kind: pathname === "/hook" ? "hook" : "status", at, payload });
      return plain(204);
    },
  });

  const heartbeat = setInterval(
    () => send(encoder.encode(`event: ping\ndata: ${Date.now()}\n\n`)),
    heartbeatMs,
  );

  return {
    webPort: web.port ?? webPort,
    intakePort: intake.port ?? intakePort,
    hostnames: [web.hostname, intake.hostname],
    apply,
    stop(): void {
      clearInterval(heartbeat);
      web.stop(true);
      intake.stop(true);
    },
  };
}
