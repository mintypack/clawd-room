import type { Limit } from "../shared/types.ts";

export type Forecast =
  | { kind: "hidden" }
  | { kind: "lasts" }
  | { kind: "runsOut"; at: number }
  | { kind: "usedUp" }
  | { kind: "reset" };

// Predicts whether a limit lasts until it resets, at the average rate so far.
export function forecast(limit: Limit, windowMs: number, now: number): Forecast {
  if (now >= limit.resetsAt) return { kind: "reset" };
  if (limit.usedPercent >= 100) return { kind: "usedUp" };
  const startedAt = limit.resetsAt - windowMs;
  const elapsed = now - startedAt;
  if (elapsed < windowMs / 10) return { kind: "hidden" };
  if (limit.usedPercent <= 0) return { kind: "lasts" };
  const at = startedAt + (elapsed * 100) / limit.usedPercent;
  return at >= limit.resetsAt ? { kind: "lasts" } : { kind: "runsOut", at };
}

export function elapsedText(since: number, now: number): string {
  const seconds = Math.floor((now - since) / 1000);
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds} sec`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} hr` : `${Math.floor(hours / 24)} days`;
}

// Follows the server's clock, because the tablet's clock can be wrong.
export class Clock {
  #offset = 0;

  sync(serverNow: number, localNow: number): void {
    this.#offset = serverNow - localNow;
  }

  now(localNow: number): number {
    return localNow + this.#offset;
  }
}
