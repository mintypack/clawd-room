import type { RoomState, Session, Wait } from "../shared/types.ts";

const minute = 60_000;
const hour = 60 * minute;

// Builds a room with made-up sessions, for looking at the page without Claude Code.
export function sampleState(name: string, now: number): RoomState | null {
  const base: Session = {
    id: "",
    name: "",
    folder: "",
    status: "working",
    statusSince: now - 2 * minute,
    missingSince: null,
    lastActive: now - 1000,
    activity: "run",
    line: "Thinking",
    waits: [],
    waitsClearedAt: null,
    turnEnded: false,
    asking: null,
    subagents: [],
    tasks: [],
    actions: [],
    lastMessage: "",
    contextPercent: 40,
    compactedAt: null,
  };
  const session = (
    id: string,
    folder: string,
    line: string,
    fields: Partial<Session>,
  ): Session => ({
    ...base,
    id,
    name: id,
    folder,
    line,
    actions: [line, "Reading auth.ts", "Searching the code"].map((text, i) => ({
      at: now - i * 9000,
      text,
    })),
    lastMessage: "The login route is in place. I am running the tests now.",
    ...fields,
  });
  const tasks = [
    "Read the auth code",
    "Add login route",
    "Run the login tests",
    "Update the README",
  ];
  const sessions: Session[] = [
    session("api-server", "/code/api", "Running the login tests", {
      contextPercent: 62,
      lastActive: now,
      tasks: tasks.map((subject, i) => ({ id: `${i}`, subject, done: i < 2 })),
    }),
    session("web-ui", "/code/web", "Editing Settings.tsx", { activity: "edit" }),
    session("docs-site", "/code/docs", "Reading STYLE.md", {
      activity: "read",
      contextPercent: 21,
    }),
    session("media-tool", "/code/media", "Running a command", { contextPercent: 81 }),
    session("data-import", "/code/import", "Searching the web", { activity: "web" }),
    session("api-tests", "/code/api", "Fixing a flaky test in the login suite", {}),
    session("notes", "/code/notes", "Finished", { status: "finished" }),
    session("old-one", "/code/old", "Finished", { status: "idle", lastActive: now - 9 * hour }),
  ];
  const agents = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ id: `agent-${i}`, type: "general-purpose" }));
  const wait = (fields: Partial<Wait>): Partial<Session> => ({
    status: "waiting",
    waits: [
      {
        id: "sample-wait",
        kind: "question",
        title: "Which database should I use?",
        detail: "",
        options: [
          { label: "Postgres", description: "Matches production" },
          { label: "SQLite", description: "No setup needed" },
        ],
        since: now - 2.5 * minute,
        agentId: null,
        toolUseId: null,
        toolKey: null,
        ...fields,
      },
    ],
  });
  const room = (count: number, first: Partial<Session> = {}): RoomState => ({
    sessions: sessions.slice(0, count).map((item, i) => (i === 0 ? { ...item, ...first } : item)),
    fiveHour: { usedPercent: 58, resetsAt: now + 1.2 * hour },
    sevenDay: { usedPercent: 71, resetsAt: now + 80 * hour },
  });

  switch (name) {
    case "empty":
      return room(0);
    case "one":
      return room(1);
    case "two":
      return room(2, { subagents: agents(3) });
    case "three":
      return room(3);
    case "four":
      return room(4, { status: "failed", line: "Stopped by an error: rate limit" });
    case "six":
      return room(6, { subagents: agents(2) });
    case "eight":
      return room(8);
    case "longNames": {
      const long = room(6);
      const names = ["Payment gateway retries and webhooks", "Checkout page accessibility work"];
      const renamed = long.sessions.map((item, i) => ({ ...item, name: names[i % 2] ?? "" }));
      return { ...long, sessions: renamed };
    }
    case "longThree": {
      const long = room(3);
      const name = "Payment gateway retries and webhooks";
      return { ...long, sessions: long.sessions.map((item) => ({ ...item, name })) };
    }
    case "waiting":
      return room(3, wait({}));
    case "alarm":
      return room(3, wait({ since: now - 6 * minute }));
    case "permission":
      return room(
        3,
        wait({
          kind: "permission",
          title: "Run a command?",
          detail: "rm -r dist && npm run build",
          options: [],
        }),
      );
    case "longQuestion":
      return room(3, wait({ title: "Should this be split into two parts? ".repeat(55) }));
    case "htmlQuestion":
      return room(
        3,
        wait({ title: "<img src=x onerror=alert(1)> Keep this?", detail: "<b>bold</b>" }),
      );
    case "asking":
      return room(3, {
        status: "asking",
        asking: "Should I keep the old login page, or remove it now that the new one works?",
      });
    case "subagents":
      return room(3, { subagents: agents(5) });
    case "finished":
      return room(3, { status: "finished", statusSince: now, line: "Finished" });
    default:
      return null;
  }
}
