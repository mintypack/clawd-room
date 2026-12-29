import type { Chime } from "./alert.ts";

const storageKey = "clawd-room-muted";
// Each note is a frequency in hertz and a start time in seconds.
const notes: Record<Chime, [number, number][]> = {
  alert: [
    [659, 0],
    [880, 0.16],
    [1319, 0.32],
    [880, 0.7],
    [1319, 0.86],
  ],
  soft: [
    [523, 0],
    [659, 0.18],
  ],
};
const volume: Record<Chime, number> = { alert: 0.3, soft: 0.12 };

// Plays the chimes. Browsers keep sound off until the page has been tapped once.
export class Sound {
  readonly #context = new AudioContext();
  #isMuted = localStorage.getItem(storageKey) === "yes";

  // Reports when the browser allows or stops sound, such as after a long sleep.
  constructor(onChange: () => void) {
    this.#context.addEventListener("statechange", onChange);
  }

  get isMuted(): boolean {
    return this.#isMuted;
  }

  get isBlocked(): boolean {
    return this.#context.state !== "running";
  }

  async unlock(): Promise<void> {
    await this.#context.resume();
  }

  toggleMute(): void {
    this.#isMuted = !this.#isMuted;
    localStorage.setItem(storageKey, this.#isMuted ? "yes" : "no");
  }

  play(chime: Chime): void {
    if (this.#isMuted || this.isBlocked) return;
    const start = this.#context.currentTime;
    for (const [frequency, delay] of notes[chime]) {
      const oscillator = this.#context.createOscillator();
      const gain = this.#context.createGain();
      oscillator.type = "triangle";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(volume[chime], start + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, start + delay + 0.5);
      oscillator.connect(gain).connect(this.#context.destination);
      oscillator.start(start + delay);
      oscillator.stop(start + delay + 0.5);
    }
  }
}
