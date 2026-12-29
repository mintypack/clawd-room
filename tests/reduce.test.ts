import { describe, expect, test } from "bun:test";
import { emptyState, type Input, reduce, type ServerState } from "../src/server/reduce.ts";
import type { OpenSession, RoomState, Session } from "../src/shared/types.ts";
import recorded from "./fixtures/recorded.json";

const start = 1_800_000_000_000;

function hook(event: string, fields: object = {}, at = start): Input {
  const payload = { session_id: "s1", cwd: "/home/user/shop", hook_event_name: event, ...fields };
  return { kind: "hook", at, payload };
}
const run = (...inputs: Input[]): ServerState => inputs.reduce(reduce, emptyState);
const only = (state: RoomState): Session => {
  const [session] = state.sessions;
  if (!session || state.sessions.length !== 1) throw new Error("expected exactly one session");
  return session;
};
const open = (fields: Partial<OpenSession> = {}): OpenSession => ({
  id: "s1",
  name: "shop",
  folder: "/home/user/shop",
  status: "busy",
  statusAt: start,
  ...fields,
});
const files = (at: number, ...sessions: OpenSession[]): Input => ({
  kind: "files",
  at,
  open: sessions,
});
const prompt = hook("UserPromptSubmit", { prompt: "Fix the login" });
const bash = (command: string, id: string, fields: object = {}, at = start) =>
  hook(
    "PreToolUse",
    { tool_name: "Bash", tool_input: { command }, tool_use_id: id, ...fields },
    at,
  );
const permission = (command: string, fields: object = {}, at = start) =>
  hook("PermissionRequest", { tool_name: "Bash", tool_input: { command }, ...fields }, at);
const postBash = (command: string, id: string, fields: object = {}) =>
  hook("PostToolUse", { tool_name: "Bash", tool_input: { command }, tool_use_id: id, ...fields });
const ask = hook("PreToolUse", {
  tool_name: "AskUserQuestion",
  tool_use_id: "q1",
  tool_input: {
    questions: [
      {
        question: "Which database?",
        header: "Database",
        options: [{ label: "Postgres", description: "Shared" }, { label: "SQLite" }],
      },
    ],
  },
});
const agent = { agent_id: "a1", agent_type: "general-purpose" };

describe("working", () => {
  test("a prompt starts work", () => {
    expect(only(run(prompt))).toMatchObject({
      name: "shop",
      folder: "/home/user/shop",
      status: "working",
      line: "Thinking",
    });
  });

  test("a tool call sets the line, activity, and newest action", () => {
    const session = only(
      run(
        prompt,
        bash("ls", "t1"),
        hook("PreToolUse", { tool_name: "Read", tool_input: { file_path: "/a/login.ts" } }),
      ),
    );
    expect(session).toMatchObject({
      status: "working",
      activity: "read",
      line: "Reading login.ts",
    });
    expect(session.actions.map((action) => action.text)).toEqual([
      "Reading login.ts",
      "Running a command",
    ]);
  });

  test("keeps the 8 newest actions", () => {
    const calls = Array.from({ length: 12 }, (_, i) => bash("ls", `t${i}`));
    expect(only(run(...calls)).actions).toHaveLength(8);
  });

  test("a tool result that arrives after the turn ended does not restart work", () => {
    const state = run(prompt, bash("ls", "t1"), hook("Stop"), postBash("ls", "t1"));
    expect(only(state).status).toBe("finished");
  });
});

describe("waiting", () => {
  test("a question waits with its options and clears when answered", () => {
    const waiting = run(prompt, ask);
    expect(only(waiting).status).toBe("waiting");
    expect(only(waiting).waits).toMatchObject([
      {
        kind: "question",
        title: "Which database?",
        since: start,
        options: [
          { label: "Postgres", description: "Shared" },
          { label: "SQLite", description: "" },
        ],
      },
    ]);
    const answered = reduce(
      waiting,
      hook("PostToolUse", { tool_name: "AskUserQuestion", tool_use_id: "q1", tool_input: {} }),
    );
    expect(only(answered)).toMatchObject({ status: "working", waits: [] });
  });

  test("the permission event for a question adds no second wait", () => {
    const again = hook("PermissionRequest", { tool_name: "AskUserQuestion", tool_input: {} });
    expect(only(run(ask, again)).waits).toHaveLength(1);
  });

  test("a finished plan waits for approval", () => {
    const plan = hook("PreToolUse", { tool_name: "ExitPlanMode", tool_use_id: "p1" });
    expect(only(run(plan)).waits).toMatchObject([{ kind: "plan", title: "Approve the plan?" }]);
  });

  test("a form waits until it is answered", () => {
    const form = run(hook("Elicitation", { mcp_server_name: "x", message: "Your username?" }));
    expect(only(form).waits).toMatchObject([{ kind: "form", title: "Your username?" }]);
    expect(only(reduce(form, hook("ElicitationResult", { action: "accept" }))).waits).toEqual([]);
  });

  test("a permission shows the command or the file", () => {
    expect(only(run(permission("rm -r dist"))).waits).toMatchObject([
      { kind: "permission", title: "Run a command?", detail: "rm -r dist" },
    ]);
    const edit = hook("PermissionRequest", {
      tool_name: "Edit",
      tool_input: { file_path: "/a/login.ts" },
    });
    expect(only(run(edit)).waits).toMatchObject([{ title: "Use Edit?", detail: "/a/login.ts" }]);
  });

  test("a permission does not carry the file that would be written", () => {
    const input = { file_path: "/a.ts", content: "secret ".repeat(1000) };
    const state = run(hook("PermissionRequest", { tool_name: "Write", tool_input: input }));
    expect(only(state).waits).toMatchObject([{ detail: "/a.ts" }]);
    expect(JSON.stringify(state)).not.toContain("secret");
  });

  test("answering one of two permissions leaves the other", () => {
    const two = run(permission("a"), permission("b"));
    const one = reduce(two, postBash("a", "t1"));
    expect(only(one).waits.map((wait) => wait.detail)).toEqual(["b"]);
    expect(only(one).status).toBe("waiting");
    expect(only(reduce(one, postBash("b", "t2"))).status).toBe("working");
  });

  test("two waits raised at the same moment have different ids", () => {
    const [first, second] = only(run(permission("a"), permission("a"))).waits;
    expect(first?.id).not.toBe(second?.id);
  });

  test("a failed or denied call clears its permission", () => {
    for (const event of ["PostToolUseFailure", "PermissionDenied"]) {
      const cleared = hook(event, { tool_name: "Bash", tool_input: { command: "a" } });
      expect(only(run(permission("a"), cleared)).waits).toEqual([]);
    }
  });

  test("interrupting clears the wait", () => {
    const state = run(prompt, permission("a"), hook("Interrupt", { reason: "permission_denied" }));
    expect(only(state)).toMatchObject({ status: "idle", line: "Stopped", waits: [] });
  });
});

describe("end of a turn", () => {
  test("finishes, keeps the message, and restarts the finished time each turn", () => {
    const done = run(prompt, hook("Stop", { last_assistant_message: "All done." }));
    expect(only(done)).toMatchObject({
      status: "finished",
      lastMessage: "All done.",
      asking: null,
    });
    const again = reduce(done, hook("Stop", {}, start + 5000));
    expect(only(again).statusSince).toBe(start + 5000);
  });

  test("a plain-text question asks quietly until the user types", () => {
    const asked = run(prompt, hook("Stop", { last_assistant_message: "A or B?" }));
    expect(only(asked)).toMatchObject({ status: "asking", asking: "A or B?", waits: [] });
    expect(only(reduce(asked, prompt))).toMatchObject({ status: "working", asking: null });
  });

  test("a subagent's result does not count as the user's answer", () => {
    const state = run(
      hook("Stop", { last_assistant_message: "A or B?" }),
      hook("UserPromptSubmit", { prompt: "<task-notification>\n<task-id>x" }),
      hook("Stop", { last_assistant_message: "The helper is done." }),
    );
    expect(only(state)).toMatchObject({ status: "asking", asking: "A or B?" });
  });

  test("a failure shows as failed", () => {
    const failed = hook("StopFailure", { error: "rate_limit" });
    expect(only(run(prompt, failed))).toMatchObject({
      status: "failed",
      line: "Stopped by an error: rate limit",
    });
  });

  test("limits a very long question", () => {
    const long = `${"word ".repeat(100_000)}?`;
    const state = run(prompt, hook("Stop", { last_assistant_message: long }));
    expect(only(state).asking?.length ?? 0).toBeLessThanOrEqual(4000);
    const questions = [{ question: long, options: [{ label: long, description: long }] }];
    const fields = { tool_name: "AskUserQuestion", tool_input: { questions } };
    expect(JSON.stringify(run(hook("PreToolUse", fields))).length).toBeLessThan(20_000);
  });

  test("limits a very long message", () => {
    const long = hook("Stop", { last_assistant_message: "x".repeat(5000) });
    expect(only(run(long)).lastMessage).toHaveLength(2000);
  });
});

describe("subagents", () => {
  const begin = hook("SubagentStart", agent);
  const end = hook("SubagentStop", agent);

  test("are counted while they run and keep the session working", () => {
    const state = run(prompt, begin, hook("Stop", { last_assistant_message: "Started." }));
    expect(only(state)).toMatchObject({ status: "working", line: "1 subagent is working" });
    expect(only(reduce(state, end))).toMatchObject({ status: "idle", subagents: [] });
  });

  test("do not change the main line", () => {
    const state = run(prompt, begin, bash("ls", "t1", agent));
    expect(only(state)).toMatchObject({ line: "Thinking", actions: [] });
  });

  test("keep their permission prompt when the main turn ends or continues", () => {
    const state = run(
      prompt,
      begin,
      permission("a", agent),
      hook("Stop"),
      hook("UserPromptSubmit", { prompt: "<task-notification>" }),
    );
    expect(only(state)).toMatchObject({ status: "waiting", waits: [{ detail: "a" }] });
    expect(only(reduce(state, end)).waits).toEqual([]);
  });

  test("that never started are ignored", () => {
    const done = run(prompt, hook("Stop"));
    expect(reduce(done, end)).toBe(done);
  });
});

describe("session files", () => {
  test("add sessions that were already open", () => {
    const state = run(files(start + 9000, open(), open({ id: "s2", status: "idle", statusAt: 5 })));
    expect(state.sessions).toMatchObject([
      { id: "s1", status: "working" },
      { id: "s2", status: "idle", lastActive: 5 },
    ]);
  });

  test("rename a session", () => {
    const state = run(prompt, files(start, open({ name: "login fix" })));
    expect(only(state).name).toBe("login fix");
  });

  test("remove a session that stays closed for 2 seconds", () => {
    const state = run(files(start, open()), files(start + 500));
    expect(reduce(state, files(start + 2000)).sessions).toHaveLength(1);
    expect(reduce(state, files(start + 2500)).sessions).toHaveLength(0);
  });

  test("clear a permission as soon as it is approved", () => {
    const state = run(prompt, permission("sleep 60"));
    const approved = open({ status: "busy", statusAt: start + 2000 });
    expect(only(reduce(state, files(start + 2100, approved))).status).toBe("waiting");
    expect(only(reduce(state, files(start + 2600, approved)))).toMatchObject({
      status: "working",
      waits: [],
    });
  });

  test("do not clear a permission that is newer than the file", () => {
    const state = run(prompt, permission("a", {}, start + 100));
    const stale = open({ status: "busy", statusAt: start });
    expect(only(reduce(state, files(start + 9000, stale))).waits).toHaveLength(1);
  });

  test("show a wait that no event reported", () => {
    const waiting = open({ status: "waiting", statusAt: start });
    expect(only(run(files(start + 1000, waiting))).waits).toEqual([]);
    const state = run(files(start + 1600, waiting));
    expect(only(state)).toMatchObject({
      status: "waiting",
      waits: [{ kind: "unknown", title: "Claude is waiting for you", since: start }],
    });
    expect(reduce(state, files(start + 2100, waiting))).toBe(state);
  });

  test("that lag behind an answer do not raise the wait again", () => {
    const waiting = open({ status: "waiting", statusAt: start });
    const answer = hook("PostToolUse", { tool_use_id: "q1" }, start + 9000);
    const answered = [files(start, open()), ask, files(start + 5000, waiting), answer];
    expect(only(run(...answered, files(start + 9030, waiting))).waits).toEqual([]);
    expect(only(run(...answered, files(start + 10_600, waiting))).waits).toHaveLength(1);
  });

  test("keep out sessions that nobody has open", () => {
    const background = { session_id: "background" };
    const listed = files(start, open());
    const state = run(listed, hook("UserPromptSubmit", background), hook("Stop", background));
    expect(only(state).id).toBe("s1");
  });

  test("may miss a session for a moment without losing it", () => {
    const known = [files(start, open()), prompt, permission("ls", {}, start + 100)];
    const missed = [files(start + 500), files(start + 1000, open())];
    expect(only(run(...known, ...missed)).waits).toMatchObject([{ detail: "ls" }]);
    const again = files(start + 5000);
    expect(run(...known, ...missed, again).sessions).toHaveLength(1);
    expect(run(...known, ...missed, again, files(start + 7000)).sessions).toEqual([]);
  });

  test("correct a session that stopped without an event", () => {
    const idle = open({ status: "idle", statusAt: start + 1000 });
    expect(only(run(prompt, files(start + 2000, idle))).status).toBe("idle");
  });

  test("change nothing when nothing changed", () => {
    const state = run(files(start, open()));
    expect(reduce(state, files(start + 500, open()))).toBe(state);
  });
});

describe("other events", () => {
  test("the status line sets context and limits", () => {
    const payload = {
      session_id: "s1",
      context_window: { used_percentage: 62 },
      rate_limits: {
        five_hour: { used_percentage: 58, resets_at: 1_800_000_100 },
        seven_day: { used_percentage: 31, resets_at: 1_800_500_000 },
      },
    };
    const state = run(prompt, { kind: "status", at: start + 9, payload });
    expect(only(state)).toMatchObject({ contextPercent: 62, lastActive: start });
    expect(state.fiveHour).toEqual({ usedPercent: 58, resetsAt: 1_800_000_100_000 });
    const without = { session_id: "s1", context_window: { used_percentage: null } };
    const next = reduce(state, { kind: "status", at: start + 10, payload: without });
    expect(next).toBe(state);
  });

  test("compacting is recorded", () => {
    const state = run(prompt, hook("PreCompact", { trigger: "manual" }));
    expect(only(state)).toMatchObject({ status: "working", line: "Tidying up the conversation" });
    const after = reduce(state, hook("PostCompact", { trigger: "manual" }, start + 5));
    expect(only(after)).toMatchObject({ status: "idle", compactedAt: start + 5 });
  });

  test("tasks are listed and completed", () => {
    const state = run(
      hook("TaskCreated", { task_id: "1", task_subject: "Add login" }),
      hook("TaskCreated", { task_id: "2", task_subject: "Test login" }),
      hook("TaskCompleted", { task_id: "1", task_subject: "Add login" }),
    );
    expect(only(state).tasks).toEqual([
      { id: "1", subject: "Add login", done: true },
      { id: "2", subject: "Test login", done: false },
    ]);
  });

  test("closing removes the session", () => {
    expect(run(prompt, hook("SessionEnd", { reason: "other" })).sessions).toEqual([]);
  });

  test("unknown or broken input changes nothing", () => {
    const state = run(prompt);
    expect(reduce(state, hook("Notification"))).toBe(state);
    expect(reduce(state, hook("SomethingNew", { session_id: "s9" }))).toBe(state);
    for (const payload of [null, 5, "x", [], {}, { session_id: 4 }, { session_id: "s1" }]) {
      expect(reduce(state, { kind: "hook", at: start, payload })).toBe(state);
      expect(reduce(state, { kind: "status", at: start, payload })).toBe(state);
    }
    const oddQuestion = { tool_name: "AskUserQuestion", tool_input: { questions: [null, 3] } };
    expect(only(reduce(state, hook("PreToolUse", oddQuestion))).status).toBe("waiting");
  });
});

test("a recorded day ends with every prompt answered", () => {
  let state = emptyState;
  let sawWaiting = 0;
  for (const row of recorded) {
    if (!row.hook) continue;
    state = reduce(state, { kind: "hook", at: start + row.at, payload: row.hook });
    if (state.sessions.some((session) => session.status === "waiting")) sawWaiting++;
  }
  expect(sawWaiting).toBeGreaterThan(5);
  expect(state.sessions.flatMap((session) => session.waits)).toEqual([]);
  expect(state.sessions.flatMap((session) => session.subagents)).toEqual([]);
});
