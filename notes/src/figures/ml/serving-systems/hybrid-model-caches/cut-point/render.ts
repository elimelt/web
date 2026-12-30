// Markup for the cut figure, in the order of events: what one prompt left in memory,
// what the second computed and added, what the third computed. Positions are shares of the longest prompt.

import { count } from "#lib/format.ts";
import { BLOCK, OWN, START, STORED, WINDOW, scene, type Scene, type Visit } from "./model.ts";

const FULL = STORED + OWN;
const pc = (blocks: number): string => `${((blocks / FULL) * 100).toFixed(3)}%`;
const tokens = (blocks: number): string => count(blocks * BLOCK);
const span = (cls: string, from: number, to: number): string => (to > from ? `<i class="hc-${cls}" style="left:${pc(from)};width:${pc(to - from)}"></i>` : "");
const state = (cls: string, at: number): string => `<i class="hc-state hc-${cls}" style="left:${pc(at)}"></i>`;

function start(at: number): string {
  if (!at) return `<span class="hc-start hc-none"><b>no place to start</b></span>`;
  const side = at > FULL / 2 ? "left" : "right";
  return `<span class="hc-start hc-${side}" style="left:${pc(at)}"><b>can start here</b></span>`;
}

const row = (label: string, note: string, strip: string, start = "", cls = ""): string =>
  `<div class="hc-row${cls}"><span class="hc-label"><span>${label} <small>${note}</small></span></span><div class="hc-strip">${strip}${start}</div></div>`;

const head = (words: string): string => `<p class="hc-head"><span>${words}</span></p>`;

/** What a layer must hold to start at the branch, drawn as an outline over what it does hold. */
const neededWindow = (at: number): string => span("needed", Math.max(0, at - WINDOW), at);
const neededState = (at: number): string => (at ? state("needed", at) : "");

/** Blocks of the window before the branch that the first prompt had dropped by its end. */
export const dropped = (at: number): [number, number] => [Math.max(0, at - WINDOW), Math.min(at, STORED - WINDOW)];

function first(s: Scene): string {
  const v = s.second;
  return (
    row("Attention", "K,V of every token", span("held", 0, STORED), start(v.attention)) +
    row("Sliding window", "K,V of the last 1,024", span("held", STORED - WINDOW, STORED) + neededWindow(s.at), start(v.window)) +
    row("Recurrent", "the state at the end", state("held", STORED) + neededState(s.at), start(v.recurrent))
  );
}

function added({ at, savedAtCut }: Scene): string {
  const [from, to] = dropped(at);
  const window = span("held", STORED - WINDOW, at) + span("later", from, to) + neededWindow(at);
  const note = (words: string): string => (savedAtCut ? words : "nothing new");
  return (
    row("Sliding window", note(`K,V of ${tokens(to - from)} more`), savedAtCut ? window : "", savedAtCut ? start(at) : "") +
    row("Recurrent", note("the state at the branch"), savedAtCut ? state("later", at) + neededState(at) : "", savedAtCut ? start(at) : "")
  );
}

const prompt = (label: string, v: Visit): string =>
  row(label, `computes ${tokens(v.length - v.reused)} of ${tokens(v.length)}`, span("reused", 0, v.reused) + span("computed", v.reused, v.length), "", " hc-prompt");

export function verdict(s: Scene): string {
  const { at } = s;
  if (at === 0) return "The next prompts share nothing with the stored one, so there is nothing to reuse.";
  if (at === STORED) return `The second prompt goes on from the exact end of the first, where all three layers can start. It reuses all ${tokens(at)} tokens.`;
  return `The second prompt shares ${tokens(at)} tokens and reuses none. The third shares the same ${tokens(at)} and reuses them all, from what the second left at the branch.`;
}

const ticks = [0, 8, 16, STORED].map((at) => `<span style="left:${pc(at)}">${tokens(at)}${at === STORED ? " tokens" : ""}</span>`).join("");

/** From top to bottom in the order it happens. */
export function rows(s: Scene): string {
  return `${head("What the first prompt left in memory")}${first(s)}
${prompt("Second prompt", s.second)}
${head("What the second prompt added at the branch")}${added(s)}
${prompt("Third prompt", s.third)}
<div class="hc-row hc-scale" aria-hidden="true"><span></span><div>${ticks}</div></div>`;
}

export const shared = (at: number): string => `the first ${tokens(at)} tokens`;
export const spoken = (at: number): string => `The next prompts share ${tokens(at)} of the stored ${tokens(STORED)} tokens`;

export function render(): string {
  const s = scene(START);
  return `<label class="hc-slider"><span class="hc-label">The next two share <small data-part="shared">${shared(START)}</small></span><span class="hc-track"><input type="range" name="cut" min="0" max="${STORED}" step="1" value="${START}" aria-label="Where the next two prompts branch off from the first" aria-valuetext="${spoken(START)}" disabled></span></label>
<div class="hc-rows" data-part="rows" style="--cut:${share(START)}">${rows(s)}</div>
<p class="hc-key"><span><i class="hc-held"></i> from the first prompt</span> <span><i class="hc-later"></i> from the second</span> <span><i class="hc-needed"></i> needed to start at the branch</span> <span><i class="hc-reused"></i> reused</span> <span><i class="hc-computed"></i> computed</span></p>
<p class="hc-verdict" data-part="verdict" aria-live="polite">${verdict(s)}</p>`;
}

export const share = (at: number): number => at / FULL;
