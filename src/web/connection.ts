import type { StreamMessage } from "../shared/types.ts";

const silentFor = 45_000;
const failingFor = 5000;
const retryMs = 3000;
const reopenEvery = 15_000;

// The server sends a heartbeat every 20 seconds, so a longer silence means the link is dead.
export function connectionStatus(
  lastHeardAt: number,
  failedAt: number | null,
  now: number,
): "live" | "lost" {
  const isFailing = failedAt !== null && now - failedAt >= failingFor;
  return isFailing || now - lastHeardAt >= silentFor ? "lost" : "live";
}

// Some dead links never report an error, so silence alone is a reason to connect again.
export function shouldReopen(lastHeardAt: number, openedAt: number, now: number): boolean {
  return now - lastHeardAt >= silentFor && now - openedAt >= reopenEvery;
}

// Keeps a live link to the server. Times use this device's own clock.
export class Connection {
  readonly #onMessage: (message: StreamMessage) => void;
  #source: EventSource | null = null;
  #retry: ReturnType<typeof setTimeout> | undefined;
  #lastHeardAt = Date.now();
  #openedAt = Date.now();
  #failedAt: number | null = null;

  constructor(onMessage: (message: StreamMessage) => void) {
    this.#onMessage = onMessage;
  }

  get lastHeardAt(): number {
    return this.#lastHeardAt;
  }

  get isLive(): boolean {
    return connectionStatus(this.#lastHeardAt, this.#failedAt, Date.now()) === "live";
  }

  reopenIfSilent(): void {
    if (shouldReopen(this.#lastHeardAt, this.#openedAt, Date.now())) this.open();
  }

  open(): void {
    this.#openedAt = Date.now();
    clearTimeout(this.#retry);
    this.#source?.close();
    const source = new EventSource("/events");
    this.#source = source;
    source.addEventListener("message", (event) => {
      this.#heard();
      this.#onMessage(JSON.parse(event.data) as StreamMessage);
    });
    source.addEventListener("ping", () => this.#heard());
    source.addEventListener("error", () => {
      this.#failedAt ??= Date.now();
      // The browser retries by itself, except after an error response.
      if (source.readyState !== EventSource.CLOSED) return;
      clearTimeout(this.#retry);
      this.#retry = setTimeout(() => this.open(), retryMs);
    });
  }

  #heard(): void {
    this.#lastHeardAt = Date.now();
    this.#failedAt = null;
  }
}
