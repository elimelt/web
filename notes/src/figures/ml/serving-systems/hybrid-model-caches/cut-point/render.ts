// Markup for the cut figure: what one prompt left in memory, layer by layer, and
// what the next two compute. Positions are shares of the longest prompt.

import { count } from "#lib/format.ts";
import { BLOCK, OWN, START, STORED, WINDOW, scene, type Scene, type Visit } from "./model.ts";

const FULL = STORED + OWN;
const pc = (blocks: number): string => `${((blocks / FULL) * 100).toFixed(3)}%`;
const tokens = (blocks: number): string => count(blocks * BLOCK);
const span = (cls: string, from: number, to: number): string => (to > from ? `<i class="hc-${cls}" style="left:${pc(from)};width:${pc(to - from)}"></i>` : "");
const state = (cls: string, at: number): string => `<i class="hc-state hc-${cls}" style="left:${pc(at)}"></i>`;

function start(at: number): string {
  const side = at > FULL / 2 ? "left" : "right";
  return `<span class="hc-start hc-${side}" style="left:${pc(at)}"><b>second can start here</b></span>`;
}

const row = (label: string, note: string, strip: string, start = ""): string =>
  `<div class="hc-row"><span class="hc-label">${label} <small>${note}</small></span><div class="hc-strip">${strip}${start}</div></div>`;

function memory(s: Scene): string {
  const { at, second: v, savedAtCut } = s;
  const extra = savedAtCut ? { tail: span("later", Math.max(0, at - WINDOW), at), state: state("later", at) } : { tail: "", state: "" };
  return (
    row("Attention", "K,V of every token", span("held", 0, STORED), start(v.attention)) +
    row("Sliding window", "K,V of the last 1,024", span("held", STORED - WINDOW, STORED) + extra.tail, start(v.window)) +
    row("Recurrent", "one running state", state("held", STORED) + extra.state, start(v.recurrent))
  );
}

const prompt = (label: string, v: Visit): string =>
  row(label, `computes ${tokens(v.length - v.reused)} of ${tokens(v.length)}`, span("reused", 0, v.reused) + span("computed", v.reused, v.length));

export function verdict(s: Scene): string {
  const { at } = s;
  if (at === 0) return "The next prompts share nothing with the stored one, so there is nothing to reuse.";
  if (at === STORED) return `The second prompt goes on from the exact end of the first, where all three layers can start. It reuses all ${tokens(at)} tokens.`;
  return `The second prompt shares ${tokens(at)} tokens and reuses none. The third shares the same ${tokens(at)} and reuses them all, from what the second left at the cut.`;
}

export function rows(s: Scene): string {
  return `<div class="hc-group"><p class="hc-head">In memory</p>${memory(s)}</div>
<div class="hc-group"><p class="hc-head">Computed</p>${prompt("Second prompt", s.second)}${prompt("Third prompt", s.third)}</div>`;
}

export const position = (at: number): string => pc(at);
export const spoken = (at: number): string => `The next prompts share ${tokens(at)} of the stored ${tokens(STORED)} tokens`;

export function render(): string {
  const s = scene(START);
  return `<label class="hc-slider"><span class="hc-label">The next prompts part from it here</span><span class="hc-track"><input type="range" name="cut" min="0" max="${STORED}" step="1" value="${START}" aria-label="Where the next prompts part from the stored one" aria-valuetext="${spoken(START)}" disabled></span></label>
<div class="hc-rows" data-part="rows" style="--cut:${START / FULL}">${rows(s)}</div>
<p class="hc-key"><span><i class="hc-held"></i> left by the first prompt</span> <span><i class="hc-later"></i> left by the second</span> <span><i class="hc-reused"></i> reused</span> <span><i class="hc-computed"></i> computed</span></p>
<p class="hc-verdict" data-part="verdict" aria-live="polite">${verdict(s)}</p>`;
}

export const share = (at: number): number => at / FULL;
