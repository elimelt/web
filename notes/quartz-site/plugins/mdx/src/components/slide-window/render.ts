// Markup for the sliding-window figure, in two forms.
//
//   preset="window-max"  every index's lifetime in the monotonic deque, one row
//                        per element and one column per step of r, inside the
//                        band of rows that form each window.
//   preset="variable"    two panels, longest-unique and min-cover, each the grid
//                        of all windows [l, r] (column r, row l, l upward),
//                        shaded where the window is valid, with the run's
//                        pointer path drawn through it and a dot on every
//                        window the brute force reads.
//
// The build renders each preset's finished run; the client redraws the same
// parts with these functions when the reader edits the input or points at a
// window.

import { esc, num } from "../../shared/format";
import { bruteCells, lifetimes, presetRun, PRESETS, validWindow, type Kind, type Run, type Window } from "./model";

export interface Props {
  preset?: string;
}

const show = (v: string | number): string => (typeof v === "number" ? num(v, 0) : v === " " ? "␣" : esc(v));
const quote = (run: Run, l: number, r: number): string => `“${run.items.slice(l, r + 1).map(show).join("")}”`;
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------------------
// Window maximum: deque lifetimes.

const DQ = { cw: 34, ch: 20, left: 46, top: 22, bottom: 26 };

export function dequeChart(run: Run): string {
  const n = run.items.length;
  const k = run.k;
  const { cw, ch, left, top } = DQ;
  const W = left + n * cw + 6;
  const H = top + n * ch + DQ.bottom;
  const x = (r: number) => left + r * cw;
  const y = (i: number) => top + i * ch;
  const parts: string[] = [];
  // Column headers (the step r) and row labels (the element's value).
  for (let r = 0; r < n; r++) parts.push(`<text class="swin-ax" x="${x(r) + cw / 2}" y="${top - 8}">${r}</text>`);
  parts.push(`<text class="swin-ax swin-ax-name" x="${left - 8}" y="${top - 8}">r</text>`);
  for (let i = 0; i < n; i++) parts.push(`<text class="swin-val" x="${left - 8}" y="${y(i) + ch / 2 + 4}">${show(run.items[i])}</text>`);
  // The window band: rows r - k + 1 .. r of column r.
  for (let r = 0; r < n; r++) {
    const lo = Math.max(0, r - k + 1);
    parts.push(`<rect class="swin-win" x="${x(r) + 1}" y="${y(lo) + 1}" width="${cw - 2}" height="${(r - lo + 1) * ch - 2}" rx="3"/>`);
  }
  // Lifetimes: one bar per index, from its push to the last step it was held.
  const lives = lifetimes(run);
  for (const life of lives) {
    const x0 = x(life.from) + 5;
    const x1 = x(life.to) + cw - 5;
    parts.push(`<rect class="swin-life" x="${x0}" y="${y(life.i) + 6}" width="${x1 - x0}" height="${ch - 12}" rx="${(ch - 12) / 2}"/>`);
    if (life.left !== "stayed") {
      const cx = x(life.to + 1) + 9;
      const cy = y(life.i) + ch / 2;
      parts.push(
        life.left === "back"
          ? `<path class="swin-popmark" d="M${cx - 3.5} ${cy - 3.5}l7 7m0 -7l-7 7"/>`
          : `<path class="swin-expmark" d="M${cx - 4} ${cy}h8"/>`,
      );
    }
  }
  // The front of the deque at each step is the window's maximum.
  const outputs: string[] = [];
  for (let r = 0; r < n; r++) {
    const front = run.frames[r + 1].deque[0];
    parts.push(`<circle class="swin-front" cx="${x(r) + cw / 2}" cy="${y(front) + ch / 2}" r="3.6"/>`);
    if (r >= k - 1) outputs.push(`<text class="swin-out" x="${x(r) + cw / 2}" y="${H - 8}">${show(run.items[front])}</text>`);
  }
  parts.push(`<text class="swin-ax swin-ax-name" x="${left - 8}" y="${H - 8}">max</text>`);
  parts.push(`<path class="swin-rule" d="M${left} ${H - DQ.bottom + 2}H${W - 6}"/>`);
  const label = `Deque lifetimes for ${n} values with k = ${k}. Window maxima: ${run.frames[n].outputs.map((v) => num(v, 0)).join(", ")}.`;
  return `<svg class="swin-svg" viewBox="0 0 ${W} ${H}" style="max-width:${W * 1.25}px" role="img" aria-label="${esc(label)}">${parts.concat(outputs).join("")}</svg>`;
}

export function dequeStats(run: Run): string {
  const lives = lifetimes(run);
  const back = lives.filter((l) => l.left === "back").length;
  const front = lives.filter((l) => l.left === "front").length;
  const n = run.items.length;
  return `${plural(n, "push", "pushes")} and ${plural(back + front, "pop")} (${back} from the back, ${front} from the front): each index enters the deque once and leaves at most once. Scanning every window in full reads k(n − k + 1) = ${run.brute} values.`;
}

// ---------------------------------------------------------------------------
// Variable-size windows: the (r, l) grid.

export const GRID = { c: 16, left: 22, top: 8, bottom: 24, right: 6 };

export interface Grid {
  W: number;
  H: number;
  n: number;
  /** Top-left corner of the cell for window [l, r]. */
  cx: (r: number) => number;
  cy: (l: number) => number;
}

export function grid(n: number): Grid {
  const { c, left, top, bottom, right } = GRID;
  // Rows l = 0..n: row n only ever holds the empty window [n, n - 1].
  return { n, W: left + n * c + right, H: top + (n + 1) * c + bottom, cx: (r) => left + r * c, cy: (l) => top + (n - l) * c };
}

/** The pointer path: the window after every move, in order. */
export const path = (run: Run): Window[] => run.frames.slice(1).map((f) => ({ l: f.l, r: f.r }));

/** Where the cursor rectangle goes for a window, or hidden. */
export function cursorAttrs(n: number, cursor: Window | null): Record<string, string> {
  const g = grid(n);
  if (!cursor) return { x: "0", y: "0", width: "0", height: "0", visibility: "hidden" };
  return { x: String(g.cx(cursor.r)), y: String(g.cy(cursor.l)), width: String(GRID.c), height: String(GRID.c), visibility: "visible" };
}

export function windowGrid(run: Run): string {
  const n = run.items.length;
  const g = grid(n);
  const c = GRID.c;
  const parts: string[] = [];
  for (let r = 0; r < n; r++) {
    for (let l = 0; l <= r; l++) {
      const ok = validWindow(run.kind, run.items, run.t, l, r);
      parts.push(`<rect class="swin-cell ${ok ? "swin-ok" : "swin-no"}" x="${g.cx(r) + 0.5}" y="${g.cy(l) + 0.5}" width="${c - 1}" height="${c - 1}"/>`);
    }
  }
  // Axis labels: the characters, under the columns and beside the rows.
  for (let i = 0; i < n; i++) {
    parts.push(`<text class="swin-ax" x="${g.cx(i) + c / 2}" y="${g.cy(0) + c + 13}">${show(run.items[i])}</text>`);
    parts.push(`<text class="swin-ax swin-ax-row" x="${GRID.left - 5}" y="${g.cy(i) + c / 2 + 4}">${show(run.items[i])}</text>`);
  }
  parts.push(`<text class="swin-ax swin-ax-name" x="${g.W - GRID.right}" y="${g.H - 1}">r →</text>`);
  parts.push(`<text class="swin-ax swin-ax-name swin-ax-start" x="2" y="${GRID.top + 10}">l ↑</text>`);
  for (const w of bruteCells(run.kind, run.items, run.t)) parts.push(`<circle class="swin-bf" cx="${g.cx(w.r) + c / 2}" cy="${g.cy(w.l) + c / 2}" r="1.7"/>`);
  const steps = path(run);
  if (steps.length) {
    const pts = steps.map((w) => `${g.cx(w.r) + c / 2} ${g.cy(w.l) + c / 2}`);
    parts.push(`<path class="swin-path" d="M${pts.join("L")}"/>`);
    parts.push(`<circle class="swin-start" cx="${g.cx(0) + c / 2}" cy="${g.cy(0) + c / 2}" r="3"/>`);
  }
  const best = run.frames.at(-1)!.best;
  if (best) parts.push(`<rect class="swin-best" x="${g.cx(best.r) + 1}" y="${g.cy(best.l) + 1}" width="${c - 2}" height="${c - 2}"/>`);
  parts.push(`<rect class="swin-cur" data-part="cursor" x="0" y="0" width="0" height="0" visibility="hidden"/>`);
  return `<svg class="swin-svg swin-gridsvg" viewBox="0 0 ${g.W} ${g.H}" style="max-width:${Math.round(g.W * 1.4)}px" role="group" aria-label="${esc(gridLabel(run))}">${parts.join("")}</svg>`;
}

function gridLabel(run: Run): string {
  const best = run.frames.at(-1)!.best;
  const what = run.kind === "longest-unique" ? "longest" : "shortest";
  const answer = best ? `The ${what} valid window is [${best.l}, ${best.r}].` : "No window is valid.";
  return `All windows of ${run.items.length} characters, column r and row l. ${answer} Arrow keys move between windows.`;
}

/** One line about the window under the cursor, or the answer when there is none. */
export function readout(run: Run, cursor: Window | null): string {
  const last = run.frames.at(-1)!;
  if (!cursor) {
    const best = last.best;
    if (run.kind === "longest-unique") return `Longest window with no repeat: ${quote(run, best!.l, best!.r)}, [${best!.l}, ${best!.r}], length ${best!.r - best!.l + 1}.`;
    return best ? `Shortest window containing t: ${quote(run, best.l, best.r)}, [${best.l}, ${best.r}], length ${best.r - best.l + 1}.` : "No window contains every character of t.";
  }
  const { l, r } = cursor;
  const ok = validWindow(run.kind, run.items, run.t, l, r);
  const why = run.kind === "longest-unique" ? (ok ? "no repeat" : "has a repeat") : ok ? "contains t" : "misses part of t";
  const onPath = path(run).some((w) => w.l === l && w.r === r);
  const read = bruteCells(run.kind, run.items, run.t).some((w) => w.l === l && w.r === r);
  const who = onPath && read ? "On the path; the brute force reads it too." : onPath ? "On the path." : read ? "Off the path; the brute force reads it." : "Neither method reads it.";
  return `[${l}, ${r}] ${quote(run, l, r)}: ${why}. ${who}`;
}

export function gridStats(run: Run): string {
  const last = run.frames.at(-1)!;
  const n = run.items.length;
  return `Path: ${last.movesR} moves of r and ${last.movesL} of l, ${last.movesR + last.movesL} in all (at most 2n = ${2 * n}). Brute force: ${run.brute} reads (dots).`;
}

const TITLES: Record<Kind, string> = {
  "window-max": "",
  "longest-unique": "Longest window with no repeated character",
  "min-cover": "Shortest window containing every character of t",
};

function panel(kind: Kind): string {
  const { preset, run } = presetRun(kind);
  const field = (name: string, label: string, value: string, size: number) =>
    `<label class="swin-field swin-field-${name}"><var>${label}</var> <input type="text" name="${name}" value="${esc(value)}" size="${size}" spellcheck="false" autocomplete="off" disabled></label>`;
  return [
    `<section class="swin-panel" data-kind="${kind}">`,
    `<p class="swin-ptitle">${TITLES[kind]}</p>`,
    `<form class="swin-inputs" autocomplete="off">${field("seq", "s", preset.seq, 14)}${kind === "min-cover" ? field("param", "t", preset.param, 4) : ""}</form>`,
    `<p class="swin-error" data-part="error" aria-live="polite"></p>`,
    `<div class="swin-plot" data-part="grid">${windowGrid(run)}</div>`,
    `<p class="swin-readout" data-part="readout" aria-live="polite">${readout(run, null)}</p>`,
    `<p class="swin-stats" data-part="stats">${gridStats(run)}</p>`,
    `</section>`,
  ].join("");
}

const key = (cls: string, text: string, shape = "swatch") => `<span class="swin-key"><span class="swin-${shape} ${cls}"></span>${text}</span>`;

export function render(props: Props = {}): string {
  if (props.preset !== "variable") {
    const { preset, run } = presetRun("window-max");
    return [
      `<figure class="swin swin-dq" data-preset="window-max">`,
      `<form class="swin-inputs" autocomplete="off">`,
      `<label class="swin-field swin-field-seq"><var>A</var> <input type="text" name="seq" value="${esc(preset.seq)}" spellcheck="false" autocomplete="off" disabled></label>`,
      `<label class="swin-field swin-field-param"><var>k</var> <input type="text" name="param" value="${esc(preset.param)}" size="3" spellcheck="false" autocomplete="off" disabled></label>`,
      `</form>`,
      `<p class="swin-error" data-part="error" aria-live="polite"></p>`,
      `<div class="swin-plot" data-part="chart">${dequeChart(run)}</div>`,
      `<div class="swin-legend">${key("swin-win", "window at step r")}${key("swin-life", "index held in the deque", "bar")}${key("swin-front", "deque front, the window maximum", "dot")}${key("swin-popmark", "popped from the back", "x")}${key("swin-expmark", "expired from the front", "dash")}</div>`,
      `<p class="swin-stats" data-part="stats">${dequeStats(run)}</p>`,
      `<figcaption>One row per element and one column per step of <var>r</var>, computed in the browser by the deque algorithm above. Edit <var>A</var> or <var>k</var> to rerun it.</figcaption>`,
      `</figure>`,
    ].join("");
  }
  return [
    `<figure class="swin swin-var" data-preset="variable">`,
    `<div class="swin-panels">${panel("longest-unique")}${panel("min-cover")}</div>`,
    `<div class="swin-legend">${key("swin-ok", "valid window")}${key("swin-no", "invalid window")}${key("swin-path", "two-pointer path", "line")}${key("swin-bf", "read by the brute force", "dot")}${key("swin-best", "answer")}</div>`,
    `<figcaption>Every window [<var>l</var>, <var>r</var>] of <var>s</var> as a cell in column <var>r</var> and row <var>l</var>, shaded by checking the window directly. The path is the sliding-window run, computed in the browser: each step moves <var>r</var> right or <var>l</var> up. Edit <var>s</var> or <var>t</var> to rerun it; point at a cell, or focus a grid and use the arrow keys, to read a window.</figcaption>`,
    `</figure>`,
  ].join("");
}

export { PRESETS };
