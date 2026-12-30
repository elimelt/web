// A still drawing: one impression falls through two trees, and the leaves it
// lands in become the ones of a vector. The shape and the vector are those of
// figure 1 in He et al. (2014); the questions are made up.

const Y = [26, 92, 158];
const CELL = 216;
/** Leaves from left to right: x, y, taken. */
const LEAVES: [number, number, boolean][] = [
  [40, Y[1], false],
  [110, Y[2], true],
  [186, Y[2], false],
  [266, Y[1], true],
  [350, Y[1], false],
];
const TAKEN = LEAVES.map((l) => l[2]);
const EDGES: [number, number, number, number, boolean, string][] = [
  [98, Y[0], 40, Y[1], false, "no"],
  [98, Y[0], 148, Y[1], true, "yes"],
  [148, Y[1], 110, Y[2], true, "no"],
  [148, Y[1], 186, Y[2], false, "yes"],
  [308, Y[0], 266, Y[1], true, "no"],
  [308, Y[0], 350, Y[1], false, "yes"],
];
const QUESTIONS: [number, number, string][] = [
  [98, Y[0], "clicked an ad this week?"],
  [148, Y[1], "on a phone?"],
  [308, Y[0], "a new ad?"],
];

export function render(): string {
  // The edge into the second question stops above its words.
  const edges = EDGES.map(([x1, y1, x2, y2, on, word]) => {
    const side = x2 < x1 ? -1 : 1;
    const [top, end, base] = [y1 + 7, y2 - (x2 === 148 ? 14 : 9), (y1 + y2) / 2 + 2];
    // The word stands clear of the line at its own height.
    const beside = x1 + ((x2 - x1) * (base - top)) / (end - top);
    return `<line class="${on ? "lv-on" : "lv-off"}" x1="${x1}" y1="${top}" x2="${x2}" y2="${end}"/><text class="lv-word" x="${(beside + side * 8).toFixed(1)}" y="${base}" text-anchor="${side < 0 ? "end" : "start"}">${word}</text>`;
  }).join("");
  const questions = QUESTIONS.map(([x, y, q]) => `<text class="lv-q" x="${x}" y="${y}" text-anchor="middle">${q}</text>`).join("");
  const leaves = LEAVES.map(
    ([x, y, on]) =>
      `<line class="lv-drop" x1="${x}" y1="${y + 8}" x2="${x}" y2="${CELL - 17}"/><circle class="${on ? "lv-hit" : "lv-miss"}" cx="${x}" cy="${y}" r="6.5"/>`,
  ).join("");
  const cells = LEAVES.map(([x, , on], i) => `<rect class="${on ? "lv-one" : "lv-zero"}" x="${x - 17}" y="${CELL - 17}" width="34" height="28" rx="3"/><text class="lv-bit" x="${x}" y="${CELL + 2.5}" text-anchor="middle">${TAKEN[i] ? 1 : 0}</text>`).join("");
  return `<svg viewBox="0 0 390 262" role="img" aria-label="An impression reaches the second of three leaves in one tree and the first of two in the other, which makes the vector 0, 1, 0, 1, 0">${edges}${questions}${leaves}${cells}
<text class="lv-note" x="195" y="${CELL + 34}" text-anchor="middle">what the linear model is given: a 1 for each leaf reached</text></svg>`;
}
