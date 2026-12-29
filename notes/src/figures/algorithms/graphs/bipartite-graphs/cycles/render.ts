// Cycles of 3 to 6 vertices, each with a largest matching (thick lines) and a
// smallest cover (filled vertices).

export interface Cycle {
  n: number;
  /** Edges of the matching: edge i joins vertex i to vertex i + 1. */
  matching: number[];
  cover: number[];
}

export const cycleWith = (n: number): Cycle => ({
  n,
  matching: Array.from({ length: Math.floor(n / 2) }, (_, i) => 2 * i),
  cover: Array.from({ length: Math.ceil(n / 2) }, (_, i) => 2 * i),
});

const WORDS = ["no", "one", "two", "three"];

export function render(): string {
  return `<div class="ol-row">${[3, 4, 5, 6]
    .map((n) => {
      const l = cycleWith(n);
      const at = Array.from({ length: n }, (_, i) => {
        const turn = -Math.PI / 2 + ((i - (n % 2 ? 0 : 0.5)) * 2 * Math.PI) / n;
        return [60 + 40 * Math.cos(turn), 56 + 40 * Math.sin(turn)].map((x) => x.toFixed(1));
      });
      const lines = at.map(([x, y], i) => `<line class="${l.matching.includes(i) ? "ol-in" : ""}" x1="${x}" y1="${y}" x2="${at[(i + 1) % n][0]}" y2="${at[(i + 1) % n][1]}"/>`).join("");
      const dots = at.map(([x, y], i) => `<circle class="${l.cover.includes(i) ? "ol-in" : ""}" cx="${x}" cy="${y}" r="7.5"/>`).join("");
      const [m, c] = [l.matching.length, l.cover.length];
      return `<div><svg viewBox="0 0 120 108" role="img" aria-label="Cycle of ${n}: ${WORDS[m]} matched edge${m > 1 ? "s" : ""}, ${WORDS[c]} vertices in the cover">${lines}${dots}</svg><p><b>${m}</b> edge${m > 1 ? "s" : ""}, <b>${c}</b> vertices</p></div>`;
    })
    .join("")}</div>`;
}
