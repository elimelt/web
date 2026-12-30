// Markup of the circle: the program, the four promises, and the operations
// with an arrow wherever one has to run before the next.

import { esc } from "#lib/format.ts";
import { MACHINES, PAIRS, TESTS, holds, links, opText, order, parse, strange, test, threads, type Link, type Pair, type State, type Test } from "./model.ts";

const WORD = { W: "store", R: "load" } as const;
export const pairText = (p: Pair): string => `${WORD[p[0] as "W" | "R"]} → ${WORD[p[1] as "W" | "R"]}`;

const BOX = { w: 88, h: 34 };
type Point = [number, number];

/** The first thread runs down the left side, the last one up the right. */
function places(t: Test): Point[] {
  const [l, r, mid] = [66, 374, 220];
  if (t.ring.length === 4) return [[l, 64], [l, 236], [r, 236], [r, 64]];
  if (t.ring.length === 5) return [[mid, 26], [l, 104], [l, 236], [r, 236], [r, 104]];
  return [[mid, 26], [l, 88], [l, 212], [mid, 274], [r, 212], [r, 88]];
}

/** From the edge of one box to the edge of the next. */
function clip([ax, ay]: Point, [bx, by]: Point): Point {
  const [dx, dy] = [bx - ax, by - ay];
  const k = Math.min((BOX.w / 2 + 5) / Math.abs(dx || 1e-9), (BOX.h / 2 + 5) / Math.abs(dy || 1e-9));
  return [ax + dx * k, ay + dy * k];
}

function arrow(a: Point, b: Point, cls: string): string {
  const p = clip(a, b);
  const q = clip(b, a);
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const [ux, uy] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
  const at = (back: number, side: number) => `${(q[0] - ux * back - uy * side).toFixed(1)},${(q[1] - uy * back + ux * side).toFixed(1)}`;
  return `<g class="${cls}"><line x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${(q[0] - ux * 7).toFixed(1)}" y2="${(q[1] - uy * 7).toFixed(1)}"/><polygon points="${at(0, 0)} ${at(10, 5)} ${at(10, -5)}"/></g>`;
}

const label = (x: number, y: number, anchor: string, lines: string[], cls: string): string =>
  lines.map((s, i) => `<text x="${x}" y="${y + i * 15}" text-anchor="${anchor}" class="${cls}">${esc(s)}</text>`).join("");

/** Beside a step inside a thread: what holds it and, where nothing in the machine does, a place for a fence. */
function side(l: Link, a: Point, b: Point, held: string, thread: number): string {
  const left = a[0] < 220;
  const [x, y, anchor] = [left ? a[0] + 16 : a[0] - 16, (a[1] + b[1]) / 2 - 17, left ? "start" : "end"];
  const text = label(x, y, anchor, [`thread ${thread}`], "mc-t-thread") + label(x, y + 15, anchor, [pairText(l.pair!), held || "may swap"], held ? "mc-t-kept" : "mc-t-open");
  if (held === "kept") return text;
  const bar = held ? `<line class="mc-bar" x1="${a[0] - 13}" x2="${a[0] + 13}" y1="${(a[1] + b[1]) / 2}" y2="${(a[1] + b[1]) / 2}"/>` : "";
  return `<g class="mc-fence" role="button" tabindex="0" data-fence="${thread}" aria-pressed="${held !== ""}" aria-label="Fence in thread ${thread}"><rect x="${left ? x - 32 : x - 84}" y="${y - 14}" width="116" height="66"/>${text}${bar}${label(x, y + 45, anchor, [held ? "− fence" : "+ fence"], "mc-t-add")}</g>`;
}

function words(l: Link, a: Point, b: Point): string {
  if (a[1] === b[1]) {
    // Between two boxes on one line: what was seen above it, what follows below.
    return label(220, a[1] - 9, "middle", [l.seen!], "mc-t-seen") + label(220, a[1] + 19, "middle", [l.so!], "mc-t-seen");
  }
  const left = Math.min(a[0], b[0]) < 100;
  const top = Math.min(a[1], b[1]) < 60;
  return label(left ? 6 : 434, top ? 20 : 278, left ? "start" : "end", [l.seen!, l.so!], "mc-t-seen");
}

export function ringSvg(s: State): string {
  const t = test(s.test);
  const at = places(t);
  const run = order(t, s.kept, s.fences);
  const parts = links(t).map((l) => {
    if (!l.pair) return arrow(at[l.from], at[l.to], "mc-seen") + words(l, at[l.from], at[l.to]);
    const held = holds(t, l, s.kept, s.fences);
    return arrow(at[l.from], at[l.to], held ? "mc-kept" : "mc-open") + side(l, at[l.from], at[l.to], held, t.ring[l.from].thread);
  });
  const boxes = t.ring.map((op, i) => {
    const [x, y] = at[i];
    const n = run ? run.indexOf(i) + 1 : 0;
    const badge = n ? `<circle cx="${x - BOX.w / 2 + 2}" cy="${y - BOX.h / 2 + 2}" r="10"/><text class="mc-n" x="${x - BOX.w / 2 + 2}" y="${y - BOX.h / 2 + 6.5}" text-anchor="middle">${n}</text>` : "";
    return `<g class="mc-op"><rect x="${x - BOX.w / 2}" y="${y - BOX.h / 2}" width="${BOX.w}" height="${BOX.h}" rx="4"/><text x="${x}" y="${y + 5}" text-anchor="middle">${opText(op)}</text>${badge}</g>`;
  });
  return `<svg viewBox="0 0 440 300" role="group" aria-label="${esc(verdictText(s))}">${parts.join("")}${boxes.join("")}<text class="mc-word" x="220" y="156" text-anchor="middle">${run ? "possible" : "impossible"}</text></svg>`;
}

/** A closed ring, or one with a piece missing. */
const sign = (open: boolean): string => `<svg class="mc-sign" viewBox="0 0 16 16" aria-hidden="true">${open ? '<path d="M8 2.5 A5.5 5.5 0 1 0 13.5 8"/>' : '<circle cx="8" cy="8" r="5.5"/>'}</svg>`;

export function tabsHtml(s: State): string {
  return TESTS.map((t) => {
    const open = order(t, s.kept) !== null;
    return `<button type="button" data-test="${t.id}" aria-pressed="${t.id === s.test}" aria-label="${t.id}, ${open ? "possible" : "impossible"}">${sign(open)}${t.id}</button>`;
  }).join("");
}

export function programHtml(s: State): string {
  const t = test(s.test);
  const result = Object.entries(strange(t)).map(([name, v]) => `${name} = ${v}`);
  const last = result.pop();
  const cols = threads(t).map((ops) => `<code>${ops.map(esc).join("<br>")}</code>`);
  return `<p class="mc-title">${esc(t.title)}${t.name ? `<small>${t.name}</small>` : ""}</p><div class="mc-code">${cols.join("")}</div><p class="mc-ask">Can it end with <b>${result.length ? `${result.join(", ")} and ` : ""}${last}</b>?</p>`;
}

export function verdictText(s: State): string {
  const t = test(s.test);
  const run = order(t, s.kept, s.fences);
  if (!run) return "No. Follow the arrows round, and each operation has to run before itself.";
  return `Yes, in the order shown: ${opText(t.ring[run[0]])} goes ahead of ${opText(t.ring[run.at(-1)!])}.`;
}

const same = (a: Set<Pair>, b: Pair[]): boolean => a.size === b.length && b.every((p) => a.has(p));

export const machinesHtml = (s: State): string => MACHINES.map((m) => `<button type="button" data-machine="${m.id}" aria-pressed="${same(s.kept, m.kept)}">${m.name}</button>`).join("");

export const START: State = { test: "SB", kept: new Set(PAIRS), fences: new Set() };

/** `start` is what the words that set the figure use, such as "R:x86". */
export function render(start = ""): string {
  const s = start ? parse(start, START) : START;
  const boxes = PAIRS.map((p) => `<label><input type="checkbox" name="${p}" ${s.kept.has(p) ? "checked " : ""}disabled><span>${pairText(p)}</span></label>`).join("");
  return `<div class="mc-tabs" data-part="tabs" role="group" aria-label="Litmus test">${tabsHtml(s)}</div>
<div class="mc-side">
<div data-part="program">${programHtml(s)}</div>
<fieldset class="mc-promises"><legend>Pairs that stay in order</legend>${boxes}</fieldset>
<div class="mc-machines" data-part="machines" role="group" aria-label="Machine">${machinesHtml(s)}</div>
</div>
<div class="mc-ring"><div data-part="ring">${ringSvg(s)}</div>
<p class="mc-verdict" data-part="verdict" aria-live="polite">${verdictText(s)}</p></div>`;
}
