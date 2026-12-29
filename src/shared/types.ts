export type Activity = "run" | "read" | "edit" | "web";
export type Status = "working" | "waiting" | "asking" | "finished" | "failed" | "idle";
export interface Wait {
  id: string; // unique per prompt, used for dismissing and for one chime each
  kind: "question" | "permission" | "plan" | "form" | "unknown";
  title: string; // the question, or "Run a command?"
  detail: string; // the command or file, "" when there is none
  options: { label: string; description: string }[];
  since: number; // epoch ms, server clock
  agentId: string | null; // set when a subagent is asking
  toolUseId: string | null;
  toolKey: string | null; // tool name plus a hash of its input
}
export interface Session {
  id: string;
  name: string;
  folder: string;
  status: Status;
  statusSince: number;
  missingSince: number | null; // when its session file was last found missing
  lastActive: number;
  activity: Activity;
  line: string;
  waits: Wait[];
  waitsClearedAt: number | null; // when an event last ended every open wait
  turnEnded: boolean; // the main turn is over, though subagents may still run
  asking: string | null;
  subagents: { id: string; type: string }[];
  tasks: { id: string; subject: string; done: boolean }[];
  actions: { at: number; text: string }[]; // newest first, at most 8
  lastMessage: string; // at most 2000 characters
  contextPercent: number | null;
  compactedAt: number | null;
}
export interface Limit {
  usedPercent: number;
  resetsAt: number; // epoch ms
}
export interface RoomState {
  sessions: Session[];
  fiveHour: Limit | null;
  sevenDay: Limit | null;
}
export interface StreamMessage {
  now: number;
  state: RoomState;
}
export interface OpenSession {
  id: string;
  name: string;
  folder: string;
  status: "busy" | "idle" | "waiting";
  statusAt: number;
}
