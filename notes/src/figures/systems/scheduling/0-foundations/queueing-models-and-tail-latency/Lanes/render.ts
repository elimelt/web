// Markup for the lanes: sixty milliseconds of sixteen workers, and under them
// how long each request that arrived in that time had to wait.

import { HELD_UP, LONG, SETTLE, SPAN, WORKERS, heldUp, scene, waits, type Rule, type Scene } from "./model.ts";

export const RULES: [Rule, string][] = [
  ["own", "Own queues"],
  ["two", "Shorter of two"],
  ["one", "One queue"],
  ["turns", "Take turns"],
];
const LANE = 10;
const TALL = 80; // ms of waiting at the top of the lower plot
const f = (x: number): string => String(Math.round(x * 100) / 100);

let made: Scene | undefined;
export const opening = (): Scene => (made ??= scene());

const box = (x: number, y: number, w: number, h: number): string => `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}z`;

/** Three paths per plot: long requests, short ones held up, the other short ones. */
export function plots(s: Scene, rule: Rule): { lanes: string; stems: string } {
  const wait = waits(s.r, s.results[rule]);
  const kind = (i: number): "long" | "held" | "fine" => (s.r.size[i] === LONG ? "long" : wait[i] > HELD_UP ? "held" : "fine");
  const lanes = { fine: "", held: "", long: "" };
  const stems = { fine: "", held: "", long: "" };
  for (const run of s.results[rule].runs) {
    const from = Math.max(run.from - SETTLE, 0);
    const to = Math.min(run.to - SETTLE, SPAN);
    if (to - from > 0.02) lanes[kind(run.request)] += box(from, run.worker * LANE + 1, to - from - 0.08, LANE - 2);
  }
  for (const i of s.shown) {
    const high = Math.max(Math.min(wait[i], TALL), 0.6);
    stems[kind(i)] += box(s.r.arrive[i] - SETTLE - 0.06, TALL - high, 0.12, high);
  }
  const paths = (p: typeof lanes): string => (["fine", "held", "long"] as const).map((k) => `<path class="la-${k}" d="${p[k]}"/>`).join("");
  return { lanes: paths(lanes), stems: paths(stems) };
}

/** Names the longest wait, and says so when it runs off the lower plot. */
export const waitLabel = (s: Scene, rule: Rule): string => {
  const w = waits(s.r, s.results[rule]);
  const most = Math.max(...s.shown.map((i) => w[i]));
  const what = rule === "turns" ? "How long each request stood in line, all its turns together" : "How long each request waited, by the moment it arrived";
  return `${what}. Longest: ${most < 9.95 ? most.toFixed(1) : Math.round(most)} ms${most > TALL ? ", drawn up to 80" : ""}.`;
};

export function verdict(s: Scene, rule: Rule): string {
  const { of, held } = heldUp(s, rule);
  return `<b>${held === 0 ? "None" : held}</b> of ${of} short requests waited more than ${HELD_UP} ms`;
}

export function render(rule: Rule = "own"): string {
  const s = opening();
  const p = plots(s, rule);
  const rules = RULES.map(([k, name]) => `<button type="button" data-rule="${k}" aria-pressed="${k === rule}" disabled>${name}</button>`).join("");
  return `<div class="la-rules" role="group" aria-label="How requests reach a worker">${rules}</div>
<p class="la-verdict" data-part="verdict" aria-live="polite">${verdict(s, rule)}</p>
<p class="la-label">What the ${WORKERS} workers do for ${SPAN} ms, a row each</p>
<svg class="la-lanes" data-part="lanes" viewBox="0 0 ${SPAN} ${WORKERS * LANE}" preserveAspectRatio="none" role="img" aria-label="One row per worker. Blocks are requests, gaps are idle time.">${p.lanes}</svg>
<p class="la-key"><span><i class="la-long"></i>takes 40 ms</span> <span><i class="la-held"></i>short, waited over ${HELD_UP} ms</span> <span><i class="la-fine"></i>other short ones</span></p>
<p class="la-label" data-part="wait-label">${waitLabel(s, rule)}</p>
<div class="la-stems"><svg data-part="stems" viewBox="0 0 ${SPAN} ${TALL}" preserveAspectRatio="none" role="img" aria-label="Waiting time of each request by arrival time">${p.stems}</svg>
${[20, 40, 60].map((ms) => `<span style="top:${100 - (ms / TALL) * 100}%"><small>${ms} ms</small></span>`).join("")}</div>`;
}
