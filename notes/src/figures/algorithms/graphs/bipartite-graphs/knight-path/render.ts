// A knight's path over all 25 squares, numbered in the order of its visits.
// Found by check_two_sides.py, which also prints it; render.test.ts checks it.

export const PATH = [
  [1, 20, 9, 14, 3],
  [10, 15, 2, 19, 24],
  [21, 8, 23, 4, 13],
  [16, 11, 6, 25, 18],
  [7, 22, 17, 12, 5],
];
const CELL = 48;

export const places = (): [number, number][] => {
  const at: [number, number][] = [];
  PATH.forEach((row, r) => row.forEach((n, c) => (at[n - 1] = [r, c])));
  return at;
};

export function render(): string {
  const mid = (k: number) => (k + 0.5) * CELL;
  const cells = PATH.flatMap((row, r) => row.map((_, c) => `<rect class="kp-${(r + c) % 2 ? "b" : "a"}" x="${c * CELL}" y="${r * CELL}" width="${CELL}" height="${CELL}"/>`)).join("");
  const path = `<polyline fill="none" points="${places().map(([r, c]) => `${mid(c)},${mid(r)}`).join(" ")}"/>`;
  const names = PATH.flatMap((row, r) => row.map((n, c) => `<circle class="kp-${(r + c) % 2 ? "b" : "a"}" cx="${mid(c)}" cy="${mid(r)}" r="13"/><text x="${mid(c)}" y="${mid(r) + 5.5}">${n}</text>`)).join("");
  const size = CELL * 5;
  return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="A board of 5 by 5 squares. A knight's path visits every square once. The squares it reaches at odd numbers are all blue and those at even numbers all orange.">${cells}${path}${names}</svg>
<figcaption>One path of a knight over all 25 squares, numbered in the order it visits them.</figcaption>`;
}
