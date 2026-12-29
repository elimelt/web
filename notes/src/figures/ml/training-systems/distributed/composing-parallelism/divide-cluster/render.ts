// Markup of the division: the product, one line of counting, two bars, and
// the divisions tried so far.

import { count } from "#lib/format.ts";
import { CAPACITY, GPUS, SEQUENCES, START, allowed, divide, type Division, type Factor, type Factors } from "./division.ts";

/** GB across the memory bar, the same in every state. */
const WIDE = 160;

const SAYS: Record<Factor, string> = { t: "share each layer", c: "share each sequence", p: "share the stack of layers" };

export const name = (d: Division): string => `${d.t} × ${d.c} × ${d.p} × ${count(d.copies)}`;
export const peak = (d: Division): string => `${d.ofPeak < 0.095 ? (100 * d.ofPeak).toFixed(1) : Math.round(100 * d.ofPeak)}%`;
const gb = (x: number): string => `${count(Math.round(x))} GB`;
const pct = (x: number): string => `${(100 * x).toFixed(2)}%`;

export const canGo = (f: Factors, k: Factor, up: boolean): boolean => allowed({ ...f, [k]: up ? f[k] * 2 : f[k] / 2 }) && Number.isInteger(up ? 1 : f[k] / 2);

function factor(d: Division, k: Factor): string {
  return `<div class="dc-factor" role="group" aria-label="GPUs that ${SAYS[k]}">
<span class="dc-set"><button type="button" data-step="${k}-" aria-label="Halve" disabled>−</button><b data-part="${k}">${d[k]}</b><button type="button" data-step="${k}+" aria-label="Double" disabled>+</button></span>
<small>${SAYS[k]}</small></div>`;
}

export function countHtml(d: Division): string {
  const team = d.team === 1 ? "Each GPU works on a sequence alone" : `<b>${count(d.team)} GPUs</b> work together on a sequence`;
  const teams = `That makes <b>${count(d.teams)} ${d.teams === 1 ? "team" : "teams"}</b> for the <b>${SEQUENCES} sequences</b> in a step.`;
  return `${team}. ${teams}`;
}

const seg = (cls: string, share: number): string => `<i class="${cls}" style="width:${pct(share)}"></i>`;

export function memoryHtml(d: Division): string {
  const shown = Math.min(1, d.memory / WIDE);
  const state = d.memory > WIDE ? shown * (d.state / d.memory) : d.state / WIDE;
  return `<span class="dc-bar" role="img" aria-label="${gb(d.state)} of weights, gradients and optimizer state, ${gb(d.activations)} of activations, on a GPU with ${CAPACITY} GB">${seg("dc-state", state)}${seg("dc-act", shown - state)}<u style="left:${pct(CAPACITY / WIDE)}"></u></span><span class="dc-read">${gb(d.memory)}${d.fits ? "" : " <em>too much</em>"}</span>`;
}

export function stepHtml(d: Division): string {
  const say = (x: number) => `${Math.round(100 * x)}%`;
  return `<span class="dc-bar" role="img" aria-label="computing ${say(d.computing)}, waiting for messages ${say(d.messages)}, nothing to do ${say(d.waiting)}">${seg("dc-compute", d.computing)}${seg("dc-message", d.messages)}${seg("dc-wait", d.waiting)}</span><span class="dc-read"><b>${peak(d)}</b> of peak</span>`;
}

/** Earlier tries, newest first; each is a button that brings it back. */
export function triesHtml(tries: Division[], live: boolean): string {
  return tries
    .map(
      (d) => `<li><button type="button" data-try="${d.t},${d.c},${d.p}"${live ? "" : " disabled"}><span>${name(d)}</span><span class="dc-mini" aria-hidden="true"><i class="dc-compute" style="width:${pct(d.computing)}"></i><i class="dc-message" style="width:${pct(d.messages)}"></i></span><span>${peak(d)}</span><span class="${d.fits ? "" : "dc-bad"}">${gb(d.memory)}</span></button></li>`,
    )
    .join("");
}

/** A key entry: the mark beside its name. */
const dot = (cls: string, words: string): string => `<span class="dc-key"><s class="${cls}"></s>${words}</span>`;

export function render(): string {
  const d = divide(START);
  return `<div class="dc-product">${factor(d, "t")}<span class="dc-times">×</span>${factor(d, "c")}<span class="dc-times">×</span>${factor(d, "p")}<span class="dc-times">×</span><div class="dc-factor dc-rest"><span class="dc-set"><b data-part="copies">${count(d.copies)}</b></span><small>copies</small></div><span class="dc-times dc-total">= ${count(GPUS)}</span></div>
<p class="dc-count" data-part="count" aria-live="polite">${countHtml(d)}</p>
<div class="dc-row"><span class="dc-name">Memory of the fullest GPU<small>${dot("dc-state", "weights, gradients, optimizer")} ${dot("dc-act", "activations")} ${dot("dc-line", `the ${CAPACITY} GB it has`)}</small></span><span class="dc-value" data-part="memory">${memoryHtml(d)}</span></div>
<div class="dc-row"><span class="dc-name">One step of an average GPU<small>${dot("dc-compute", "computing")} ${dot("dc-message", "messages")} ${dot("dc-wait", "nothing to do")}</small></span><span class="dc-value" data-part="step">${stepHtml(d)}</span></div>
<div class="dc-tries" data-part="shelf" hidden><p>Tried so far</p><ol data-part="tries"></ol></div>
<p class="dc-note">A model, not a measurement: Llama 3 405B, ${SEQUENCES} sequences of 131,072 tokens in a step, computing at an assumed 55% of peak.</p>`;
}
