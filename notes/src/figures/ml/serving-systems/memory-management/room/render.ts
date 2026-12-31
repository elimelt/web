// Markup of the memory figure. The build draws it with the whole context
// reserved for every request; client.ts redraws the parts that change.

import { count } from "#lib/format.ts";
import { PROMISES, ROW, ROWS, layout, stateOf, type Piece, type State } from "./model.ts";

const PITCH = 8;
const HIGH = 6;
/** The state the figure opens on. */
export const START = "8192";

const path = (pieces: Piece[]): string => pieces.map((p) => `M${p.from} ${p.row * PITCH}h${p.to - p.from}v${HIGH}H${p.from}z`).join("");

export function pictureSvg(s: State): string {
  const p = layout(s.requests);
  const rows = Array.from({ length: ROWS }, (_, row) => ({ row, from: 0, to: ROW }));
  return `<path class="rm-free" d="${path(rows)}"/><path class="rm-empty" d="${path(p.empty)}"/><path class="rm-prompt" d="${path(p.prompt)}"/><path class="rm-answer" d="${path(p.answer)}"/><path class="rm-start" d="${p.starts.map((b) => `M${b.from} ${b.row * PITCH}v${HIGH}`).join("")}"/>`;
}

/** The largest reservation gives every request 8,192 tokens, prompt included. */
export const promised = (name: string): string => (name === "8192" ? "up to 8,192 in total" : `${count(Number(name))} tokens`);

export const used = (s: State): string => `${Math.round(s.used * 100)}%`;
export const back = (s: State): string => (s.back === 0 ? "0" : s.back < 10 ? s.back.toFixed(1) : count(Math.round(s.back)));

export function describe(s: State): string {
  return `${s.requests.length} requests at one moment, in ${ROWS} GiB. On average ${s.running} run at once, ${used(s)} of the memory holds KV cache, there are ${back(s)} preemptions per 100 requests, and ${count(s.again)} tokens per request are recomputed.`;
}

export function render(): string {
  const s = stateOf(START);
  const at = PROMISES.indexOf(START);
  const how = (value: string, words: string) => `<label><input type="radio" name="how" value="${value}"${value === "same" ? " checked" : ""} disabled> ${words}</label>`;
  const key = (kind: string, words: string) => `<span><svg class="rm-swatch" viewBox="0 0 18 10" aria-hidden="true"><path class="rm-${kind}" d="M0 0h18v10H0z"/></svg> ${words}</span>`;
  return `<fieldset class="rm-how"><legend>Memory allocated to each request</legend>
${how("same", "prompt + fixed reservation")}${how("exact", "prompt + exact answer length")}${how("blocks", "blocks, as needed")}</fieldset>
<label class="rm-promise"><span>Reservation for the answer <output name="promise">${promised(START)}</output></span><input type="range" name="step" min="0" max="${PROMISES.length - 1}" step="1" value="${at}" aria-label="Reservation for the answer" aria-valuetext="${promised(START)}" disabled></label>
<dl class="rm-score"><div><dt>requests running</dt><dd data-part="running">${s.running}</dd></div><div><dt>memory holding KV cache</dt><dd data-part="used">${used(s)}</dd></div><div><dt>preemptions per 100 requests</dt><dd data-part="back">${back(s)}</dd></div><div><dt>tokens recomputed per request</dt><dd data-part="again">${count(s.again)}</dd></div></dl>
<p class="rm-key">${key("prompt", "prompt")} ${key("answer", "answer so far")} ${key("empty", "reserved, not yet filled")} ${key("free", "free")}</p>
<svg class="rm-picture" data-part="picture" viewBox="0 0 ${ROW} ${ROWS * PITCH - (PITCH - HIGH)}" preserveAspectRatio="none" role="img" aria-label="${describe(s)}">${pictureSvg(s)}</svg>
<p class="rm-foot">One step of the simulation, 1 GiB per row. The numbers above are averages. <span class="rm-scattered">Each request's blocks are drawn side by side, but in memory they are scattered.</span></p>`;
}
