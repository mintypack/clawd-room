import type { Limit, OpenSession, RoomState, Session, Status, Wait } from "../shared/types.ts";
import { finiteNumber, isRecord, text } from "./guards.ts";
import { describeTool } from "./phrases.ts";
import { findQuestion } from "./question.ts";

export type Input =
  | { kind: "hook"; at: number; payload: unknown }
  | { kind: "status"; at: number; payload: unknown }
  | { kind: "files"; at: number; open: OpenSession[] };

// The room, plus whether the session files have been read, which makes them the list to trust.
export interface ServerState extends RoomState {
  filesRead: boolean;
}

type Payload = Record<string, unknown>;
type Handler = (session: Session, payload: Payload, at: number) => Session;

const maxActions = 8;
const maxMessage = 2000;
const maxDetail = 4000;
const maxOption = 500;
// How long a session may be missing from the session files before it is removed.
// A file cannot be read while Claude Code is writing it.
const missingAfter = 2000;
// How long the session file must show an answer before a wait is cleared.
// The status is briefly "busy" between two prompts that follow each other.
const answeredAfter = 500;
// How long the session file must show a wait before one is added without an event.
const unreportedAfter = 1500;

export const emptyState: ServerState = {
  sessions: [],
  fiveHour: null,
  sevenDay: null,
  filesRead: false,
};

function newSession(id: string, folder: string, at: number): Session {
  return {
    id,
    name: folder.split(/[\\/]/).at(-1) || "Claude Code",
    folder,
    status: "idle",
    statusSince: at,
    missingSince: null,
    lastActive: at,
    activity: "run",
    line: "Ready",
    waits: [],
    waitsClearedAt: null,
    turnEnded: true,
    asking: null,
    subagents: [],
    tasks: [],
    actions: [],
    lastMessage: "",
    contextPercent: null,
    compactedAt: null,
  };
}

function withStatus(session: Session, status: Status, at: number): Session {
  return session.status === status ? session : { ...session, status, statusSince: at };
}

const isMainWait = (wait: Wait) => wait.agentId === null;

function addWait(
  session: Session,
  wait: Pick<Wait, "kind" | "title"> & Partial<Wait>,
  at: number,
): Session {
  const added: Wait = {
    id: `${session.id}:${at}:${session.waits.length}`,
    detail: "",
    options: [],
    since: at,
    agentId: null,
    toolUseId: null,
    toolKey: null,
    ...wait,
  };
  // A prompt from the main session means its turn is still running.
  const turnEnded = session.turnEnded && !isMainWait(added);
  return withStatus({ ...session, turnEnded, waits: [...session.waits, added] }, "waiting", at);
}

function subagentLine(count: number): string {
  return count === 1 ? "1 subagent is working" : `${count} subagents are working`;
}

// Removes the matching waits. A session with none left goes back to what it was doing.
function clearWaits(session: Session, isDone: (wait: Wait) => boolean, at: number): Session {
  const waits = session.waits.filter((wait) => !isDone(wait));
  if (waits.length === session.waits.length) return session;
  const cleared = { ...session, waits };
  if (waits.length > 0) return cleared;
  if (session.asking !== null && session.turnEnded) return withStatus(cleared, "asking", at);
  const isBusy = !session.turnEnded || session.subagents.length > 0;
  return withStatus(cleared, isBusy ? "working" : "idle", at);
}

const toolKey = (payload: Payload) =>
  `${text(payload.tool_name)} ${Bun.hash(JSON.stringify(payload.tool_input ?? null))}`;

function addQuestions(session: Session, payload: Payload, at: number): Session {
  const input = isRecord(payload.tool_input) ? payload.tool_input : {};
  const questions = Array.isArray(input.questions) ? input.questions.filter(isRecord) : [];
  const toolUseId = text(payload.tool_use_id) || null;
  const agentId = text(payload.agent_id) || null;
  const shared = { kind: "question" as const, toolUseId, agentId, toolKey: toolKey(payload) };
  if (questions.length === 0) {
    return addWait(session, { ...shared, title: "Claude has a question" }, at);
  }
  return questions.reduce<Session>((current, question) => {
    const options = Array.isArray(question.options) ? question.options.filter(isRecord) : [];
    return addWait(
      current,
      {
        ...shared,
        title: text(question.question).slice(0, maxDetail) || "Claude has a question",
        options: options.map((option) => ({
          label: text(option.label).slice(0, maxOption),
          description: text(option.description).slice(0, maxOption),
        })),
      },
      at,
    );
  }, session);
}

const startTool: Handler = (session, payload, at) => {
  const name = text(payload.tool_name);
  if (name === "AskUserQuestion") return addQuestions(session, payload, at);
  const agentId = text(payload.agent_id) || null;
  if (name === "ExitPlanMode") {
    const toolUseId = text(payload.tool_use_id) || null;
    const title = "Approve the plan?";
    return addWait(
      session,
      { kind: "plan", title, toolUseId, agentId, toolKey: toolKey(payload) },
      at,
    );
  }
  if (agentId !== null) return session;
  const { activity, line } = describeTool(name, payload.tool_input);
  const actions = [{ at, text: line }, ...session.actions].slice(0, maxActions);
  const working = { ...session, activity, line, actions, turnEnded: false };
  return working.waits.length > 0 ? working : withStatus(working, "working", at);
};

const requestPermission: Handler = (session, payload, at) => {
  const name = text(payload.tool_name);
  if (name === "AskUserQuestion" || name === "ExitPlanMode") return session;
  const input = isRecord(payload.tool_input) ? payload.tool_input : {};
  const detail = text(input.command) || text(input.file_path) || text(input.url);
  return addWait(
    session,
    {
      kind: "permission",
      title: name === "Bash" ? "Run a command?" : `Use ${name}?`,
      detail: detail.slice(0, maxDetail),
      agentId: text(payload.agent_id) || null,
      toolKey: toolKey(payload),
    },
    at,
  );
};

const endTool: Handler = (session, payload, at) => {
  const id = text(payload.tool_use_id);
  const key = toolKey(payload);
  return clearWaits(
    session,
    (wait) => (wait.toolUseId !== null ? wait.toolUseId === id : wait.toolKey === key),
    at,
  );
};

const submitPrompt: Handler = (session, payload, at) => {
  // Claude Code sends this prompt itself when a subagent finishes.
  const isTyped = !text(payload.prompt).startsWith("<task-notification>");
  const waits = session.waits.filter((wait) => !isMainWait(wait));
  const next: Session = {
    ...session,
    waits,
    line: "Thinking",
    activity: "run",
    turnEnded: false,
    asking: isTyped ? null : session.asking,
  };
  return withStatus(next, waits.length > 0 ? "waiting" : "working", at);
};

// Ends the main turn. Prompts from subagents stay open, because subagents outlive the turn.
function endTurn(session: Session, status: Status, line: string, at: number): Session {
  const waits = session.waits.filter((wait) => !isMainWait(wait));
  const ended = { ...session, waits, line, turnEnded: true };
  if (session.subagents.length > 0 && status !== "asking" && status !== "failed") {
    const busy = { ...ended, line: subagentLine(session.subagents.length) };
    return withStatus(busy, waits.length > 0 ? "waiting" : "working", at);
  }
  if (waits.length > 0) return withStatus(ended, "waiting", at);
  return { ...ended, status, statusSince: at };
}

const handlers: Record<string, Handler> = {
  UserPromptSubmit: submitPrompt,
  PreToolUse: startTool,
  PermissionRequest: requestPermission,
  PermissionDenied: endTool,
  PostToolUse: endTool,
  PostToolUseFailure: endTool,
  Elicitation: (session, payload, at) =>
    addWait(
      session,
      {
        kind: "form",
        title: text(payload.message).slice(0, maxDetail) || "Claude needs some details",
      },
      at,
    ),
  ElicitationResult: (session, _payload, at) =>
    clearWaits(session, (wait) => wait.kind === "form", at),
  Stop: (session, payload, at) => {
    const message = text(payload.last_assistant_message);
    const asking = findQuestion(message)?.slice(0, maxDetail) ?? session.asking;
    const next = { ...session, asking, lastMessage: message.slice(0, maxMessage) };
    return endTurn(
      next,
      asking === null ? "finished" : "asking",
      asking === null ? "Finished" : asking,
      at,
    );
  },
  StopFailure: (session, payload, at) => {
    const reason = text(payload.error).replaceAll("_", " ") || "unknown";
    return endTurn(session, "failed", `Stopped by an error: ${reason}`, at);
  },
  Interrupt: (session, _payload, at) => endTurn(session, "idle", "Stopped", at),
  SubagentStart: (session, payload) => {
    const id = text(payload.agent_id);
    if (id === "" || session.subagents.some((subagent) => subagent.id === id)) return session;
    return {
      ...session,
      subagents: [...session.subagents, { id, type: text(payload.agent_type) }],
    };
  },
  SubagentStop: (session, payload, at) => {
    const id = text(payload.agent_id);
    const subagents = session.subagents.filter((subagent) => subagent.id !== id);
    if (subagents.length === session.subagents.length) return session;
    const next = clearWaits({ ...session, subagents }, (wait) => wait.agentId === id, at);
    if (!next.turnEnded || next.status !== "working") return next;
    if (subagents.length > 0) return { ...next, line: subagentLine(subagents.length) };
    return withStatus({ ...next, line: "Subagents are done" }, "idle", at);
  },
  PreCompact: (session, _payload, at) =>
    withStatus({ ...session, line: "Tidying up the conversation" }, "working", at),
  PostCompact: (session, payload, at) => {
    const compacted = { ...session, compactedAt: at };
    if (payload.trigger !== "manual") return { ...compacted, line: "Thinking" };
    return withStatus({ ...compacted, line: "Ready" }, "idle", at);
  },
  TaskCreated: (session, payload) => {
    const id = text(payload.task_id);
    const others = session.tasks.filter((task) => task.id !== id);
    return {
      ...session,
      tasks: [...others, { id, subject: text(payload.task_subject), done: false }],
    };
  },
  TaskCompleted: (session, payload) => ({
    ...session,
    tasks: session.tasks.map((task) =>
      task.id === payload.task_id ? { ...task, done: true } : task,
    ),
  }),
};

// Every hook event the room listens to.
export const hookEvents = [...Object.keys(handlers), "SessionEnd"];

function reduceHook(state: ServerState, payload: unknown, at: number): ServerState {
  if (!isRecord(payload)) return state;
  const id = text(payload.session_id);
  const event = text(payload.hook_event_name);
  if (id === "") return state;
  if (event === "SessionEnd") {
    const sessions = state.sessions.filter((session) => session.id !== id);
    return sessions.length === state.sessions.length ? state : { ...state, sessions };
  }
  const handler = Object.hasOwn(handlers, event) ? handlers[event] : undefined;
  if (!handler) return state;
  const known = state.sessions.find((session) => session.id === id);
  // Background runs, such as claude -p, send events but are not open sessions.
  if (!known && state.filesRead) return state;
  const before = known ?? newSession(id, text(payload.cwd), at);
  const after = handler(before, payload, at);
  if (after === before) return state;
  const hasCleared = before.waits.length > 0 && after.waits.length === 0;
  const waitsClearedAt = hasCleared ? at : after.waitsClearedAt;
  const active = { ...after, waitsClearedAt, lastActive: at };
  return {
    ...state,
    sessions: known
      ? state.sessions.map((session) => (session.id === id ? active : session))
      : [...state.sessions, active],
  };
}

function readLimit(value: unknown): Limit | null {
  if (!isRecord(value)) return null;
  const usedPercent = finiteNumber(value.used_percentage);
  const resetsAt = finiteNumber(value.resets_at);
  return usedPercent === null || resetsAt === null
    ? null
    : { usedPercent, resetsAt: resetsAt * 1000 };
}

function newerLimit(current: Limit | null, next: Limit | null): Limit | null {
  if (next === null) return current;
  const isSame = current?.usedPercent === next.usedPercent && current.resetsAt === next.resetsAt;
  return isSame ? current : next;
}

function reduceStatus(state: ServerState, payload: unknown): ServerState {
  if (!isRecord(payload)) return state;
  const limits = isRecord(payload.rate_limits) ? payload.rate_limits : {};
  const context = isRecord(payload.context_window) ? payload.context_window : {};
  const contextPercent = finiteNumber(context.used_percentage);
  const fiveHour = newerLimit(state.fiveHour, readLimit(limits.five_hour));
  const sevenDay = newerLimit(state.sevenDay, readLimit(limits.seven_day));
  const target = state.sessions.find((session) => session.id === payload.session_id);
  const isNewContext =
    target !== undefined && contextPercent !== null && target.contextPercent !== contextPercent;
  if (!isNewContext && fiveHour === state.fiveHour && sevenDay === state.sevenDay) return state;
  const sessions = isNewContext
    ? state.sessions.map((session) =>
        session === target ? { ...session, contextPercent } : session,
      )
    : state.sessions;
  return { ...state, sessions, fiveHour, sevenDay };
}

// Brings one session in line with what its file says.
function matchFile(session: Session, file: OpenSession, at: number): Session {
  const age = at - file.statusAt;
  let next = session.name === file.name ? session : { ...session, name: file.name };
  if (file.status === "waiting") {
    // The file can still say "waiting" just after an event reported the answer.
    const quietFor = at - Math.max(file.statusAt, next.waitsClearedAt ?? 0);
    if (next.waits.length > 0 || quietFor < unreportedAfter) return next;
    const title = "Claude is waiting for you";
    return addWait(next, { kind: "unknown", title, since: file.statusAt }, file.statusAt);
  }
  if (age < answeredAfter) return next;
  next = clearWaits(next, (wait) => wait.since < file.statusAt, at);
  const hasStopped =
    file.status === "idle" && next.status === "working" && file.statusAt > next.lastActive;
  if (!hasStopped) return next;
  return withStatus({ ...next, line: "Ready", turnEnded: true, subagents: [] }, "idle", at);
}

function reduceFiles(state: ServerState, open: OpenSession[], at: number): ServerState {
  const filesById = new Map(open.map((file) => [file.id, file]));
  const kept = state.sessions
    .filter(
      ({ id, missingSince }) =>
        filesById.has(id) || missingSince === null || at - missingSince < missingAfter,
    )
    .map((session) => {
      const file = filesById.get(session.id);
      if (!file) return session.missingSince === null ? { ...session, missingSince: at } : session;
      const found = session.missingSince === null ? session : { ...session, missingSince: null };
      return matchFile(found, file, at);
    });
  const knownIds = new Set(state.sessions.map((session) => session.id));
  const added = open
    .filter((file) => !knownIds.has(file.id))
    .map((file) => {
      const session = newSession(file.id, file.folder, file.statusAt);
      const isBusy = file.status === "busy";
      const line = isBusy ? "Working" : "Ready";
      const status: Status = isBusy ? "working" : "idle";
      const opened = { ...session, name: file.name, turnEnded: !isBusy };
      return matchFile({ ...opened, line, status }, file, at);
    });
  const isSame =
    state.filesRead &&
    added.length === 0 &&
    kept.length === state.sessions.length &&
    kept.every((session, index) => session === state.sessions[index]);
  return isSame ? state : { ...state, filesRead: true, sessions: [...kept, ...added] };
}

// Returns the next state, or the same object when nothing changed.
export function reduce(state: ServerState, input: Input): ServerState {
  switch (input.kind) {
    case "hook":
      return reduceHook(state, input.payload, input.at);
    case "status":
      return reduceStatus(state, input.payload);
    case "files":
      return reduceFiles(state, input.open, input.at);
  }
}
