// Markup for the block-cache figure. The build replays the recorded trace up
// to the reader's first eviction; the client redraws the raster, the cache
// slots and the scores from these functions after every choice.

import { esc } from "../../shared/format";
import trace from "../../../../../../content/ml/serving-systems/inf-llm-block-cache/trace.json";
import { advance, choose, DECAY, POLICIES, replay, start, type Policy, type Run, type Trace } from "./model";

export const TRACE: Trace = trace as Trace;
export const MIN_CAP = 4;
export const MAX_CAP = 8;
export const FIRST_CAP = 6;

export interface State {
  capacity: number;
  run: Run;
  policies: Record<Policy, Run>;
}

export function initialState(capacity = FIRST_CAP): State {
  const policies = Object.fromEntries(POLICIES.map((p) => [p, replay(p, TRACE, capacity)])) as Record<Policy, Run>;
  return { capacity, run: advance(start(capacity), TRACE), policies };
}

export const names: Record<Policy, string> = {
  infllm: "InfLLM score",
  lru: "LRU",
  fifo: "FIFO",
  belady: "Belady (offline)",
};
const short: Record<Policy, string> = { infllm: "Inf", lru: "LRU", fifo: "FIFO", belady: "OPT" };

const LX = 30;
const CW = 11;
const RH = 10;
const TOP = 40;
const PX = LX + TRACE.blocks * CW + 10;
const PW = 34;
export const W = PX + 5 * PW + 4;
export const H = TOP + TRACE.steps.length * RH + 8;

const bname = (b: number): string => `B${b}`;

export function raster(s: State): string {
  const { run } = s;
  const nb = TRACE.blocks;
  const parts: string[] = [];
  for (let b = 0; b < nb; b += 4) parts.push(`<text class="block-cache-tick" x="${LX + b * CW + CW / 2}" y="${TOP - 8}" text-anchor="middle">${b}</text>`);
  parts.push(`<text class="block-cache-tick" x="${LX}" y="11">memory blocks →</text>`);
  ["you", ...POLICIES].forEach((p, j) => {
    const x = PX + j * PW + PW / 2;
    parts.push(`<text class="block-cache-tick${p === "you" ? " block-cache-you" : ""}" x="${x}" y="${TOP - 8}" text-anchor="middle">${p === "you" ? "you" : short[p as Policy]}</text>`);
  });
  parts.push(`<text class="block-cache-tick" x="${PX}" y="11">misses per step</text>`);
  const outcome = new Map(run.outcomes.map((o) => [`${o.t}:${o.block}`, o.hit]));
  TRACE.steps.forEach((step, t) => {
    const y = TOP + t * RH;
    if (t === run.t && !run.done) parts.push(`<rect class="block-cache-now" x="0" y="${y - 1}" width="${W}" height="${RH + 1}"/>`);
    if (t % 5 === 0) parts.push(`<text class="block-cache-tick" x="${LX - 4}" y="${y + RH - 2}" text-anchor="end">${t}</text>`);
    parts.push(`<rect class="block-cache-row" x="${LX}" y="${y}" width="${nb * CW}" height="${RH - 1}"/>`);
    for (const b of step.blocks) {
      const o = outcome.get(`${t}:${b}`);
      const cls = o === undefined ? "block-cache-req" : o ? "block-cache-hit" : "block-cache-miss";
      parts.push(`<rect class="${cls}" x="${LX + b * CW + 1}" y="${y + 0.5}" width="${CW - 2}" height="${RH - 2}"/>`);
    }
    const counts: (number | null)[] = [t < run.t || run.done ? run.stepMisses[t] : null, ...POLICIES.map((p) => (t < run.t || run.done ? s.policies[p].stepMisses[t] : null))];
    counts.forEach((c, j) => {
      if (!c) return;
      const x0 = PX + j * PW + PW / 2 - ((c - 1) * 5) / 2;
      for (let k = 0; k < c; k++) parts.push(`<circle class="block-cache-dot${j === 0 ? " block-cache-you" : ""}" cx="${x0 + k * 5}" cy="${y + RH / 2 - 0.5}" r="2"/>`);
    });
  });
  const label = `Retrieval raster: ${TRACE.steps.length} decoding steps (rows) by ${nb} memory blocks (columns), with hits and misses of your cache so far and misses per step for each policy.`;
  return `<svg class="block-cache-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${parts.join("")}</svg>`;
}

export function prompt(s: State): string {
  const { run } = s;
  if (run.done) {
    const opt = s.policies.belady.misses;
    return `<strong>Done.</strong> You missed ${run.misses} times over ${TRACE.steps.length} steps; the offline optimum misses ${opt}.`;
  }
  const step = TRACE.steps[run.t];
  const p = run.pending!;
  return `<strong>Step ${run.t}</strong> retrieves ${step.blocks.map(bname).join(", ")}. ${bname(p.block)} is not in the cache: pick a block to evict.`;
}

export function slots(s: State, enabled: boolean): string {
  const { run } = s;
  const step = run.done ? null : TRACE.steps[run.t];
  const picks = new Map<number, string[]>();
  if (run.pending) {
    for (const p of POLICIES) {
      const b = choose(p, run, TRACE);
      picks.set(b, [...(picks.get(b) ?? []), short[p]]);
    }
  }
  return run.slots
    .map((slot, k) => {
      if (!slot) return `<button type="button" class="block-cache-slot block-cache-empty" data-slot="${k}" disabled><span class="block-cache-bid">empty</span></button>`;
      const needed = step?.blocks.includes(slot.block) ?? false;
      const can = !!run.pending?.candidates.includes(slot.block);
      const who = picks.get(slot.block);
      const state = needed ? "needed this step" : can ? "evict" : "";
      const label = `${bname(slot.block)}, score ${slot.score.toFixed(3)}, last retrieved at step ${slot.lastUsed}${needed ? ", needed this step" : ""}${who ? `. Evicted by ${who.join(", ")}` : ""}.`;
      return [
        `<button type="button" class="block-cache-slot${needed ? " block-cache-needed" : ""}" data-block="${slot.block}" aria-label="${esc(label)}"${enabled && can ? "" : " disabled"}>`,
        `<span class="block-cache-line"><span class="block-cache-bid">${bname(slot.block)}</span><span class="block-cache-who">${who ? who.join(" ") : state === "needed this step" ? "needed" : ""}</span></span>`,
        `<span class="block-cache-meta">s ${slot.score.toFixed(2)} · used ${slot.lastUsed}</span>`,
        `</button>`,
      ].join("");
    })
    .join("");
}

export function scores(s: State): string {
  const { run } = s;
  const upto = run.done ? TRACE.steps.length : run.t;
  const sum = (r: Run) => r.stepMisses.slice(0, upto).reduce((a, b) => a + b, 0);
  const row = (name: string, so: number, all: string, cls = "") => `<tr${cls ? ` class="${cls}"` : ""}><th scope="row">${name}</th><td>${so}</td><td>${all}</td></tr>`;
  return [
    `<table class="block-cache-table"><thead><tr><th scope="col">Misses</th><th scope="col">to step ${upto}</th><th scope="col">all ${TRACE.steps.length}</th></tr></thead><tbody>`,
    row("You", sum(run), run.done ? String(run.misses) : "…", "block-cache-yourow"),
    ...POLICIES.map((p) => row(names[p], sum(s.policies[p]), String(s.policies[p].misses))),
    `</tbody></table>`,
  ].join("");
}

export interface Props {
  caption?: unknown;
}

const CAPTION = `Replay of a retrieval trace recorded from a stand-in lookup: each step's current text and local window are matched by TF-IDF against 128-word blocks of the InfLLM paper's own text, and the top 3 blocks are retrieved. No language model was run. The InfLLM score is s ← ${DECAY}·s + a with a the block's share of the relevance; Belady's rule evicts the block retrieved farthest in the future and needs the whole trace.`;

export function render(props: Props = {}): string {
  const s = initialState();
  const caption = typeof props.caption === "string" ? props.caption : CAPTION;
  return [
    `<figure class="block-cache">`,
    `<div class="block-cache-body">`,
    `<div class="block-cache-panel">`,
    `<div class="block-cache-cap"><span>GPU cache slots</span><span class="block-cache-step"><button type="button" name="cap-down" aria-label="Fewer slots" disabled>−</button><output name="cap" aria-live="polite">${s.capacity}</output><button type="button" name="cap-up" aria-label="More slots" disabled>+</button></span></div>`,
    `<p class="block-cache-prompt" data-part="prompt" aria-live="polite">${prompt(s)}</p>`,
    `<div class="block-cache-slots" data-part="slots">${slots(s, false)}</div>`,
    `<div class="block-cache-scores" data-part="scores">${scores(s)}</div>`,
    `<button type="button" name="restart" class="block-cache-restart" disabled>Restart</button>`,
    `</div>`,
    `<div class="block-cache-raster" data-part="raster">${raster(s)}</div>`,
    `</div>`,
    `<figcaption>${esc(caption)}</figcaption>`,
    `</figure>`,
  ].join("");
}
