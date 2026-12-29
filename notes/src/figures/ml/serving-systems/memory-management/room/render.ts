// Markup of the memory figure. The build draws it with every request promised
// the whole context; client.ts redraws the parts that change.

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

/** The longest promise fills up to the model's limit, prompt included. */
export const promised = (name: string): string => (name === "8192" ? "up to the limit, 8,192" : `${count(Number(name))} tokens`);

export const used = (s: State): string => `${Math.round(s.used * 100)}%`;
export const back = (s: State): string => (s.back === 0 ? "0" : s.back < 10 ? s.back.toFixed(1) : count(Math.round(s.back)));

export function describe(s: State): string {
  return `One moment: ${s.requests.length} requests share ${ROWS} GiB. On average ${s.running} run at once, ${used(s)} of the memory holds K,V, and ${back(s)} per 100 requests are sent back.`;
}

export function render(): string {
  const s = stateOf(START);
  const at = PROMISES.indexOf(START);
  const how = (value: string, words: string) => `<label><input type="radio" name="how" value="${value}"${value === "same" ? " checked" : ""} disabled> ${words}</label>`;
  return `<fieldset class="rm-how"><legend>Room each request is given</legend>
${how("same", "its prompt plus the same promise for all")}${how("exact", "exactly what it will need")}${how("blocks", "16 tokens at a time")}</fieldset>
<label class="rm-promise"><span>Promise for the answer <output name="promise">${promised(START)}</output></span><input type="range" name="step" min="0" max="${PROMISES.length - 1}" step="1" value="${at}" aria-label="Promise for the answer" aria-valuetext="${promised(START)}" disabled></label>
<dl class="rm-score"><div><dt>requests running</dt><dd data-part="running">${s.running}</dd></div><div><dt>memory holding K,V</dt><dd data-part="used">${used(s)}</dd></div><div><dt>sent back, per 100</dt><dd data-part="back">${back(s)}</dd></div></dl>
<p class="rm-key"><span><i class="rm-prompt"></i> prompt</span> <span><i class="rm-answer"></i> answer so far</span> <span><i class="rm-empty"></i> promised, still empty</span> <span><i class="rm-free"></i> free</span></p>
<svg data-part="picture" viewBox="0 0 ${ROW} ${ROWS * PITCH - (PITCH - HIGH)}" preserveAspectRatio="none" role="img" aria-label="${describe(s)}">${pictureSvg(s)}</svg>
<p class="rm-foot">One moment of a simulated server with real requests, drawn in order of arrival, 1 GiB to a row. The numbers are averages.</p>`;
}
