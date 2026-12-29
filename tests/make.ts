import type { Session, Wait } from "../src/shared/types.ts";

export const now = 1_800_000_000_000;

export function makeSession(fields: Partial<Session> = {}): Session {
  return {
    id: "s1",
    name: "shop",
    folder: "/home/user/shop",
    status: "working",
    statusSince: now,
    missingSince: null,
    lastActive: now,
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
    contextPercent: null,
    compactedAt: null,
    ...fields,
  };
}

export function makeWait(fields: Partial<Wait> = {}): Wait {
  return {
    id: "w1",
    kind: "question",
    title: "Which database?",
    detail: "",
    options: [],
    since: now,
    agentId: null,
    toolUseId: null,
    toolKey: null,
    ...fields,
  };
}
