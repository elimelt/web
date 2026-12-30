// Markup for the pad figure: three pictures in a row, and three such rows when
// the pad is used again. Every row and every column XORs to its last picture.

import { H, SHIP, W, WORDS, inkWhere, pad, seeded, xor, type Draw, type Picture } from "./model.ts";

export interface State {
  first: Picture;
  second: Picture;
  draw: Draw;
  /** Chance that a pad bit is 1, in percent. */
  chance: number;
}

export const START: State = { first: SHIP, second: WORDS, draw: seeded(1), chance: 50 };

/** The ink as one path, a rectangle for each run of pixels in a row. */
export function ink(p: Picture): string {
  let d = "";
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!p[y * W + x]) continue;
      const from = x;
      while (x < W && p[y * W + x]) x++;
      d += `M${from} ${y}h${x - from}v1h-${x - from}z`;
    }
  }
  return d;
}

export const NAMES = ["first", "pad", "cipher", "second", "pad2", "cipher2", "sum", "blank", "sum2"] as const;
export type Name = (typeof NAMES)[number];

export function pictures({ first, second, draw, chance }: State): Record<Name, Picture> {
  const k = pad(draw, chance / 100);
  const cipher = xor(first, k);
  const cipher2 = xor(second, k);
  return { first, pad: k, cipher, second, pad2: k, cipher2, sum: xor(first, second), blank: xor(k, k), sum2: xor(cipher, cipher2) };
}

const percent = (x: number): string => `${Math.round(x * 100)}%`;

/** Picture ink among all pixels, then among those that are ink and those that are paper in the cipher. */
export function count(s: State, twice: boolean): string {
  const { first, cipher } = pictures(s);
  const [picture, seen] = twice ? ["picture 1", "cipher 1"] : ["the picture", "the cipher"];
  const all = first.reduce((sum, v) => sum + v, 0) / first.length;
  const where = (value: 0 | 1, name: string) => {
    const share = inkWhere(cipher, value, first);
    return Number.isNaN(share) ? `${seen} has no ${name}` : `<b>${percent(share)}</b> where ${seen} is ${name}`;
  };
  return `Ink in ${picture}: <b>${percent(all)}</b> of all pixels, ${where(1, "ink")}, ${where(0, "paper")}.`;
}

const LABEL: Record<Name, string> = {
  first: "Picture 1. You can draw on it: arrow keys move, space flips a pixel",
  pad: "The pad",
  cipher: "Cipher 1, picture 1 XOR the pad",
  second: "Picture 2. You can draw on it: arrow keys move, space flips a pixel",
  pad2: "The same pad",
  cipher2: "Cipher 2, picture 2 XOR the same pad",
  sum: "Picture 1 XOR picture 2",
  blank: "The pad XOR itself: blank",
  sum2: "Cipher 1 XOR cipher 2: the same as picture 1 XOR picture 2",
};

/** Pictures in columns 1, 3 and 5 with their captions below, and the signs between them. */
function row(names: [Name, Name, Name], captions: [string, string, string], all: Record<Name, Picture>, extra: string): string {
  const cells = names.map((n, i) => {
    const cursor = n === "first" || n === "second" ? `<rect class="pp-at" width="1" height="1" x="24" y="16"/>` : "";
    return `<svg class="pp-c${i} pp-${n}" viewBox="0 0 ${W} ${H}" data-pic="${n}" role="img" aria-label="${LABEL[n]}"><path data-part="${n}" d="${ink(all[n])}"/>${cursor}</svg><span class="pp-c${i} pp-name" aria-hidden="true">${captions[i]}</span>`;
  });
  return `<div class="pp-row${extra}">${cells.join("")}<b class="pp-op pp-xor" aria-hidden="true">⊕</b><b class="pp-op pp-is" aria-hidden="true">=</b></div>`;
}

export function render(): string {
  const all = pictures(START);
  return `<div class="pp-sheet">
${row(["first", "pad", "cipher"], ["picture (draw on it)", "pad", "cipher"], all, "")}
<div data-part="again" hidden>
${row(["second", "pad2", "cipher2"], ["picture 2", "the same pad", "cipher 2"], all, "")}
${row(["sum", "blank", "sum2"], ["picture 1 ⊕ picture 2", "the pad cancels", "cipher 1 ⊕ cipher 2"], all, " pp-total")}
</div>
</div>
<p class="pp-count" role="status" data-part="count">${count(START, false)}</p>
<div class="pp-controls">
<label class="pp-chance">A pad bit is 1 with chance <output name="chanceText">${START.chance}%</output><input type="range" name="chance" min="0" max="100" step="1" value="${START.chance}" disabled></label>
<label><input type="checkbox" name="twice" disabled> Use the pad again</label>
<button type="button" data-part="fresh" disabled>New pad</button>
<button type="button" data-part="clear" disabled>Blank picture</button>
</div>`;
}
