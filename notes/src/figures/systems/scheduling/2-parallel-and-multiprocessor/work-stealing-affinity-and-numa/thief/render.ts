// Markup of a run of two workers: the call tree as far as it has run, the
// tasks that wait, and a line with the result or the idle worker's choice.

import { deepest, shapes } from "../draw.ts";
import type { Run } from "../steal.ts";
import { TREE, auto, kept, play } from "./model.ts";

export const ROW = 21;
export const WIDTH = 344;
export const HEIGHT = (deepest(TREE) + 1) * ROW;
const NAME = ["A", "B"];
const RULES = { oldest: play(auto("oldest")).steals.length, newest: play(auto("newest")).steals.length };
const plural = (k: number, one: string): string => `${k} ${one}${k === 1 ? "" : "s"}`;

/** The tree at a tick: what has run in colour, and what was stolen with a mark. */
export function treeSvg(r: Run, tick: number, choose: boolean): string {
  const x = (at: number) => Math.round((at / 64) * WIDTH * 100) / 100;
  const ran = (c: number) => r.at[c] >= 0 && r.at[c] <= tick;
  const stolen = new Set(r.steals.filter((s) => s.tick <= tick).map((s) => s.call));
  const waits = TREE.lo.map((_, c) => c).filter((c) => !ran(c) && TREE.parent[c] >= 0 && ran(TREE.parent[c]));
  const body = shapes(TREE, WIDTH, ROW, (c) => (ran(c) ? `ws-w${r.by[c]}` : null), 1);
  const box = (c: number) => `x="${x(TREE.lo[c]) + 0.75}" y="${TREE.depth[c] * ROW + 0.75}" width="${Math.max(x(TREE.hi[c]) - x(TREE.lo[c]) - 2.5, 2)}" height="${ROW - 2.5}"`;
  const marks = [...stolen].map((c) => `<path class="ws-mark" d="M${x(TREE.lo[c])} ${TREE.depth[c] * ROW}h${Math.min(9, x(TREE.hi[c]) - x(TREE.lo[c]) - 1)}l-${Math.min(9, x(TREE.hi[c]) - x(TREE.lo[c]) - 1)} 9z"/>`).join("");
  const deque = choose && r.waiting >= 0 ? r.deques[1 - r.waiting] : [];
  const waiting = waits.map((c) => {
    const i = deque.indexOf(c);
    if (i < 0) return stolen.has(c) ? "" : `<rect class="ws-wait" ${box(c)}/>`;
    const age = deque.length === 1 ? "the only task" : i === 0 ? "the oldest task" : i === deque.length - 1 ? "the newest task" : `task ${i + 1} of ${deque.length} by age`;
    // The whole row takes the click: a deque holds one task per row.
    return `<g class="ws-pick" role="button" tabindex="0" data-i="${i}" aria-label="Steal ${age}"><rect class="ws-row" x="0" y="${TREE.depth[c] * ROW}" width="${WIDTH}" height="${ROW}"/><rect class="ws-wait" ${box(c)}/></g>`;
  });
  return `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" role="group" aria-label="The tree of calls, coloured by the worker that ran each">${body}${waiting.join("")}${marks}</svg>`;
}

export function sayHtml(r: Run, first: boolean): string {
  if (r.waiting < 0) return `Done in ${r.ticks} ticks with <b>${plural(r.steals.length, "steal")}</b>. Always taking the oldest needs ${RULES.oldest}, always the newest ${RULES.newest}.`;
  const w = r.waiting;
  const waits = r.deques[1 - w].length;
  const had = kept(r, w);
  const why = first || had === null ? `<b class="ws-t${w}">${NAME[w]}</b> is idle.` : `That task kept <b class="ws-t${w}">${NAME[w]}</b> busy for ${plural(had, "tick")}.`;
  return `${why} ${NAME[1 - w]} has ${plural(waits, "task")} waiting. Click the one that ${NAME[w]} should steal.`;
}

export const countHtml = (r: Run, tick: number): string => `${plural(r.steals.filter((s) => s.tick <= tick).length, "steal")}, tick ${tick}`;

export function render(): string {
  const r = play(auto("oldest"));
  const end = (rule: "oldest" | "newest") => {
    const d = play(auto(rule));
    return `<p>Always the ${rule}: ${plural(d.steals.length, "steal")}</p>${treeSvg(d, d.ticks, false)}`;
  };
  return `<p class="ws-say" data-part="say" aria-live="polite">${sayHtml(r, false)}</p>
<div data-part="tree">${treeSvg(r, r.ticks, true)}</div>
<div class="ws-foot"><span data-part="count">${countHtml(r, r.ticks)}</span><button type="button" name="oldest" disabled>always the oldest</button><button type="button" name="newest" disabled>always the newest</button><button type="button" name="again" disabled>choose each steal</button></div>
<p class="ws-key"><i class="ws-k0"></i>run by A <i class="ws-k1"></i>run by B <i class="ws-kw"></i>waiting <i class="ws-km"></i>stolen</p>
<noscript>${end("newest")}</noscript>`;
}
