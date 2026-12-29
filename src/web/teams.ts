const colors = [
  "#8fd6b4",
  "#7cc7ff",
  "#c9a7ff",
  "#ff9d5c",
  "#ffd24a",
  "#f08fb0",
  "#a8d65c",
  "#5fc9c9",
];

// Gives each project folder its own desk color, in the order the folders appear.
export class TeamColors {
  readonly #byFolder = new Map<string, string>();

  colorOf(folder: string): string {
    const known = this.#byFolder.get(folder);
    if (known !== undefined) return known;
    const color = colors[this.#byFolder.size % colors.length] ?? "#8fd6b4";
    this.#byFolder.set(folder, color);
    return color;
  }
}
