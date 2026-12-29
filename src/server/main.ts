import { homedir } from "node:os";
import { join } from "node:path";
import { startServers } from "./server.ts";
import { readOpenSessions } from "./sessions.ts";

const sessionsDir = join(homedir(), ".claude", "sessions");
const pollMs = 500;

const servers = startServers({
  webPort: 4310,
  intakePort: 4311,
  webRoot: join(import.meta.dir, "..", "..", "dist"),
  heartbeatMs: 20_000,
});
console.log(`Clawd Room is at http://localhost:${servers.webPort}`);

for (;;) {
  const open = await readOpenSessions(sessionsDir, "/proc");
  if (open !== null) servers.apply({ kind: "files", at: Date.now(), open });
  await Bun.sleep(pollMs);
}
