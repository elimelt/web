// Markup for the message cutter: a row of gradients to cut, and the GPU and
// the network over the same stretch of time.

import { esc } from "#lib/format.ts";
import { MiB, N, PIECES, START, least, run, type Outcome, type State } from "./model.ts";

/** One time scale for every state the controls reach. */
const SPAN = 350;
const x = (ms: number): string => `${((Math.min(ms, SPAN) / SPAN) * 100).toFixed(2)}%`;
export const ms = (v: number): string => (v < 10 ? v.toFixed(1) : String(Math.round(v)));

/** "blocks.11.fc2.weight" is the twelfth layer's second matrix. */
const pieceName = (i: number): string => {
  const [, block, matrix] = PIECES[i].name.split(".");
  return matrix ? `layer ${Number(block) + 1}, ${matrix === "fc2" ? "second" : "first"} matrix` : "output layer";
};

export function rowHtml(s: State, live: boolean): string {
  let message = 0;
  let held = 0;
  return PIECES.map((p, i) => {
    const sends = s.cut.includes(i + 1);
    const size = Math.round(p.bytes / MiB);
    const cls = `dm-piece${message % 2 ? " dm-odd" : ""}${sends ? " dm-sends" : ""}`;
    held += p.bytes;
    // Under the piece that sends a message stands what leaves with it.
    const mark = `<i></i>${sends ? `<span>↓${Math.round(held / MiB)}</span>` : ""}`;
    if (sends) {
      message++;
      held = 0;
    }
    const last = i === N - 1;
    return `<button type="button" class="${cls}" data-piece="${i + 1}" aria-pressed="${sends}"${live && !last ? "" : " disabled"} tabindex="${i ? -1 : 0}" aria-label="${esc(`${pieceName(i)}, ${size} MiB: ${sends ? "a message leaves after it" : "waits for a later one"}`)}">${mark}</button>`;
  }).join("");
}

export function chartHtml(o: Outcome): string {
  const work = o.messages
    .map((m, i) => {
      const from = m.from ? o.ready[m.from - 1] : 0;
      return `<i class="dm-work" style="left:${x(from)};width:${x(m.ready - from)}"></i>`;
    })
    .join("");
  const wait = `<i class="dm-wait" style="left:${x(o.done)};width:${x(o.wait)}"></i>`;
  const sent = o.messages
    .map((m, i) => {
      const width = ((m.end - m.start) / SPAN) * 100;
      // A number of two digits needs 2.8% of the wide figure and 5% of a phone's.
      const label = width > 2.8 ? `<b${width > 5 ? "" : ' class="dm-tight"'}>${Math.round(m.bytes / MiB)}</b>` : "";
      return `<i class="dm-message${i % 2 ? " dm-odd" : ""}" style="left:${x(m.start)};width:${width.toFixed(2)}%">${label}</i>`;
    })
    .join("");
  const ticks = [0, 100, 200, 300].map((t) => `<span style="left:${x(t)}">${t}${t ? "" : " ms"}</span>`).join("");
  return `<p class="dm-lane">GPU: backward pass, <span class="dm-waits">then waiting</span></p><div class="dm-track">${work}${wait}</div>
<p class="dm-lane">Network: messages, in MiB</p><div class="dm-track">${sent}</div>
<div class="dm-axis" aria-hidden="true">${ticks}</div>`;
}

export function scoreHtml(s: State, o: Outcome, best: number[]): string {
  const n = o.messages.length;
  const close = 0.05;
  const done =
    o.wait <= Math.min(...best) + close ? "The shortest wait possible." : n > 1 && n < N && o.wait <= best[n] + close ? `The shortest wait with ${n} messages.` : "";
  return `<b>${n} message${n === 1 ? "" : "s"}.</b> The GPU waits <b>${ms(o.wait)} ms</b>. <span class="dm-done">${done}</span>`;
}

export function render(): string {
  const o = run(START);
  return `<p class="dm-task">The gradients of 25 matrices, last layer first. Select a matrix to end a message after it, or select it again to undo that. ↓ is the size of the message in MiB.</p>
<div class="dm-row" data-part="row">${rowHtml(START, false)}</div>
<div data-part="chart">${chartHtml(o)}</div>
<p class="dm-score" data-part="score" aria-live="polite">${scoreHtml(START, o, least(START.tokens, START.delay))}</p>
<div class="dm-foot"><label><span>Tokens per GPU: <output data-part="count">${START.tokens}</output></span><input type="range" name="tokens" min="32" max="192" step="8" value="${START.tokens}" disabled></label><label class="dm-check"><input type="checkbox" name="delay" disabled> ten times the fixed delay</label></div>
<p class="dm-key">Computed from one recorded backward pass and a measured delay and speed. The messages were not recorded.</p>`;
}
