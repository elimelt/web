// Markup of the wallpaper map: the cells, the loops with all their repeats,
// the products they stand for and one line about the cover.

import { MAPS, WINDOW, bits, cellAt, cells, cellsText, count, id, judge, parseLoops, product, zerosIn, type Block, type Fn, type MapName } from "../model.ts";
import { FRAME, box, labels, literalsHtml, literalsSay, pct } from "../plane.ts";

export interface Loop {
  block: Block;
  /** Index of its colour, kept while other loops come and go. */
  colour: number;
}

export interface State {
  name: string;
  fn: Fn;
  loops: Loop[];
  /** The loop whose fixed digits the labels show: the last drawn, or the one pointed at. */
  active: number;
  /** A drag in progress or just refused, in window positions. */
  draft: null | { r: number; c: number; h: number; w: number; bad: boolean };
  /** What happened last, when it needs saying. */
  said: string;
}

export function start(map: MapName): State {
  const { name, on, dc, loops } = MAPS[map];
  return { ...state({ on: [...on], dc: [...dc] }, parseLoops(loops)), name };
}
export const state = (fn: Fn, blocks: Block[]): State => ({
  name: "F",
  fn,
  loops: blocks.map((block, i) => ({ block, colour: i })),
  active: blocks.length - 1,
  draft: null,
  said: "",
});

/** These blocks as loops, each in the colour it already has among the old ones. */
export function recolour(old: Loop[], blocks: Block[]): Loop[] {
  const kept = new Map(old.map((l) => [id(l.block), l.colour]));
  const taken = new Set(blocks.flatMap((b) => kept.get(id(b)) ?? []));
  return blocks.map((block) => {
    let colour = kept.get(id(block)) ?? 0;
    if (!kept.has(id(block))) while (taken.has(colour)) colour++;
    taken.add(colour);
    return { block, colour };
  });
}

const COLOURS = ["blue", "orange", "green", "purple"];
const colour = (i: number) => `--loop:var(--c-${COLOURS[i % 4]})`;
/** A box in hundredths of a cell. */
const place = (x: number, y: number, w: number, h: number) => `left:${pct(x / 100)};top:${pct(y / 100)};width:${pct(w / 100)};height:${pct(h / 100)}`;

/** Every copy of a block that shows in the window, as [row, column] of its first cell. */
function copies(b: Block): [number, number][] {
  const at = (from: number, size: number) => (size === 4 ? [0] : [from - 4, from, from + 4].filter((p) => p + size > -1 && p < 5));
  return at(b.r, b.h).flatMap((r) => at(b.c, b.w).map((c) => [r, c] as [number, number]));
}

/** x, y, width and height in hundredths of a cell. A side of four has no ends, so its band runs out of the picture. */
function rect(b: Block, [r, c]: [number, number], inset: number): [number, number, number, number] {
  const [x, w] = b.w === 4 ? [-100, 800] : [(c + 1) * 100 + inset, b.w * 100 - 2 * inset];
  const [y, h] = b.h === 4 ? [-100, 800] : [(r + 1) * 100 + inset, b.h * 100 - 2 * inset];
  return [x, y, w, h];
}
const insetOf = (l: Loop) => ({ 1: 15, 2: 12, 4: 8, 8: 5, 16: 4 })[l.block.h * l.block.w]! + (l.colour % 3) * 2.5;

/** One name for each loop, on its edge, where it hits no other name. */
function names(loops: Loop[]): string {
  const taken: [number, number, number, number][] = [];
  return loops
    .map((l) => {
      const p = product(l.block);
      const w = 20 + 19 * Math.max(1, p.length);
      const spots = copies(l.block).flatMap((at) => {
        const [x, y, bw, bh] = rect(l.block, at, insetOf(l));
        // Only the part of this copy that lies in the map itself.
        const [x0, x1] = [Math.max(x, 100), Math.min(x + bw, 500)];
        const [y0, y1] = [Math.max(y, 100), Math.min(y + bh, 500)];
        if (x1 - x0 < 40 || y1 - y0 < 40) return [];
        const edges = [y, y + bh].filter((v) => v > 100 && v < 500);
        const mid = (x0 + x1 - w) / 2;
        const across = x1 - x0 > w + 12 ? [x0 + 6, x1 - w - 6, mid] : [mid];
        return (edges.length ? edges : [y0 + 14, y1 - 14]).flatMap((v) => across.map((u) => [u, v]));
      });
      const cost = ([x, y]: number[]) => {
        const over = taken.filter(([a, b, c, d]) => x < a + c && x + w > a && y - 15 < b + d && y + 15 > b).length;
        const out = Math.max(0, 100 - x) + Math.max(0, x + w - 500) + Math.max(0, 100 - y) + Math.max(0, y - 500);
        return over * 1000 + out;
      };
      const [x, y] = spots.reduce((best, s) => (cost(s) < cost(best) - 1 ? s : best));
      taken.push([x, y - 15, w, 30]);
      return `<span class="km-name" style="${colour(l.colour)};left:${pct((x + w / 2) / 100)};top:${pct(y / 100)}">${literalsHtml(p)}</span>`;
    })
    .join("");
}

/** The drawing area in layers, so that a drag never replaces the cell under the finger. */
export function cellsHtml(s: State): string {
  const held = new Set(s.loops.flatMap((l) => cells(l.block)));
  return WINDOW.flatMap((r) =>
    WINDOW.map((c) => {
      const m = cellAt(r, c);
      const kind = s.fn.on.includes(m) ? "one" : s.fn.dc.includes(m) ? "x" : "zero";
      const text = kind === "one" ? "1" : kind === "x" ? `X${held.has(m) ? "<small>1</small>" : ""}` : "0";
      return `<span class="km-cell km-${kind}${held.has(m) ? " km-held" : ""}" style="${box(r, c)}">${text}<sub>${m}</sub></span>`;
    }),
  ).join("");
}

export function loopsHtml(s: State): string {
  const rects = s.loops
    .flatMap((l) => copies(l.block).map((at) => ({ l, at })))
    .map(({ l, at }) => {
      const [x, y, w, h] = rect(l.block, at, insetOf(l));
      return `<span class="km-loop${l.colour % 8 >= 4 ? " km-again" : ""}" style="${colour(l.colour)};${place(x, y, w, h)}"></span>`;
    })
    .join("");
  return rects + names(s.loops);
}

/** The loop being drawn, with every 0 it takes in. */
export function draftHtml(s: State): string {
  const d = s.draft;
  if (!d) return "";
  const zeros = Array.from({ length: d.h * d.w }, (_, i) => [d.r + Math.floor(i / d.w), d.c + (i % d.w)]).filter(([r, c]) => {
    const m = cellAt(r, c);
    return !s.fn.on.includes(m) && !s.fn.dc.includes(m);
  });
  const hits = zeros.map(([r, c]) => `<span class="km-hit" style="${place((c + 1) * 100, (r + 1) * 100, 100, 100)}"></span>`).join("");
  return `${hits}<span class="km-loop km-draft${d.bad ? " km-bad" : ""}" style="${place((d.c + 1) * 100 + 5, (d.r + 1) * 100 + 5, d.w * 100 - 10, d.h * 100 - 10)}"></span>`;
}

/** The labels, with the digits the active loop's cells share in its colour. */
export function labelsHtml(s: State): string {
  const l = s.loops[s.active];
  if (!l) return labels();
  const fixed = new Set(product(l.block).map((p) => p.name));
  const spans = (at: number, from: number, size: number) => ((at - from) % 4 + 4) % 4 < size;
  return labels(undefined, (axis, at, i) => {
    const mine = axis === "r" ? spans(at, l.block.r, l.block.h) : spans(at, l.block.c, l.block.w);
    if (!mine) return "";
    return fixed.has(axis === "r" ? "AB"[i] : "CD"[i]) ? ` class="km-fixed" style="${colour(l.colour)}"` : ' class="km-free"';
  });
}

const plural = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

export function sumHtml(s: State): string {
  const terms = s.loops.map(
    (l, i) =>
      `<button type="button" name="term" value="${i}" style="${colour(l.colour)}" aria-label="Remove the loop ${literalsSay(product(l.block))}">${literalsHtml(product(l.block))}<b aria-hidden="true">×</b></button>`,
  );
  const name = s.name === "not F" ? '<i class="km-bar">F</i>' : `<i>${s.name}</i>`;
  return `<span class="km-of">${name} =</span> ${terms.join(' <span class="km-plus">+</span> ') || '<span class="km-of">…</span>'}`;
}

export function verdictHtml(s: State): string {
  const blocks = s.loops.map((l) => l.block);
  const j = judge(s.fn, blocks);
  const total = s.fn.on.length;
  const cost = `<b>${plural(count(blocks), "literal")}</b>`;
  const cover = !total
    ? "There is no 1 to cover."
    : j.left.length
      ? `${cost} so far. ${j.left.length === total ? `None of the ${total} ones is in a loop.` : `${j.left.length} of the ${total} ones ${j.left.length === 1 ? "is" : "are"} still outside.`}`
      : j.shortest
        ? `${cost}. Every 1 is covered, and no cover has fewer.`
        : `${cost}. Every 1 is covered, but a cover with fewer exists.`;
  return `${s.said ? `<span class="km-said">${s.said}</span> ` : ""}${cover}`;
}

export const refusal = {
  zero: (b: Block, f: Fn) => {
    const z = zerosIn(b, f);
    return z.length === 1 ? `That loop contains a 0, at ABCD = ${bits(z[0])}.` : `That loop contains ${z.length} zeros.`;
  },
  side: () => "A side of 3 cells gives no product term. Sides are 1, 2 or 4.",
  inside: (b: Block) => `That loop lies inside ${literalsHtml(product(b))} and adds nothing.`,
  took: (n: number, b: Block) => `${literalsHtml(product(b))} replaces ${n === 1 ? "a smaller loop" : `${n} smaller loops`}.`,
};

export function render(map: MapName, own: boolean): string {
  const s = start(map);
  const field = (name: string, label: string, value: number[]) =>
    `<label>${label} <input type="text" name="${name}" value="${cellsText(value)}" spellcheck="false" autocomplete="off" autocorrect="off" maxlength="60" disabled></label>`;
  const inputs = own ? `<div class="km-own">${field("on", "Cells with 1", s.fn.on)}${field("dc", "with X", s.fn.dc)}</div>` : "";
  return `<div class="km-map">
<div class="km-labels" data-part="labels">${labelsHtml(s)}</div>
<div class="km-plane" data-part="plane" tabindex="0" role="application" aria-roledescription="Karnaugh map" aria-label="Karnaugh map of ${s.name}. Arrow keys move, Shift and arrows stretch a loop, Enter draws it, Backspace removes the last one.">
<div data-part="cells">${cellsHtml(s)}</div>
<div class="km-layer" data-part="loops" aria-hidden="true">${loopsHtml(s)}</div>
${FRAME}
<div class="km-layer" data-part="draft" aria-hidden="true"></div>
</div>
<p class="km-keys" aria-hidden="true"><kbd>arrows</kbd> move <kbd>Shift</kbd>+<kbd>arrows</kbd> stretch <kbd>Enter</kbd> draw <kbd>⌫</kbd> undo</p>
</div>
<div class="km-side">${inputs}
<p class="km-sum" data-part="sum">${sumHtml(s)}</p>
<p class="km-verdict" data-part="verdict" aria-live="polite">${verdictHtml(s)}</p>
<button type="button" name="clear" class="km-clear"${s.loops.length ? "" : " hidden"} disabled>Remove all loops</button>
<span class="km-say" data-part="say" aria-live="polite"></span>
</div>`;
}

