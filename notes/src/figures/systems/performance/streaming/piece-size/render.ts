// Markup: the cost of streaming 1 GiB against the size of a piece, and two
// rulers under it. The lower one is the upper one shifted by the number of
// pieces, because on a log scale multiplying is moving.

import { count } from "#lib/format.ts";
import { BYTES, FIRST, L2, LAST, MEASURED, bytes, callTime, calls, modelTime, place, time } from "./model.ts";

export const PIECES = [1, 20, 200];
export const START = { step: 12, pieces: 20 };
const TOP = 400;
const SPAN = LAST - FIRST;

/** Below this step the calls alone run off the top of the plot. */
const TOPS = Math.log2(callTime(1) / (TOP - BYTES));

const pct = (v: number): string => `${(v * 100).toFixed(3)}%`;
export const left = (size: number): string => pct(place(size));
const up = (ms: number): string => pct(Math.min(ms, TOP) / TOP);

export const held = (n: number): string => `memory filled by ${n === 1 ? "1 piece" : `${n} pieces`}`;

/** Everything the figure says about one state. */
export function say(step: number, pieces: number) {
  const size = 2 ** step;
  const t = time(size);
  return {
    left: left(size),
    piece: bytes(size),
    calls: count(calls(size)),
    time: t ? `${count(Math.round(t.ms))} ms` : "not measured",
    from: t ? (t.from === "measured" ? "measured" : "estimated") : "",
    memory: bytes(size * pieces),
    shift: `${((-Math.log2(pieces) / SPAN) * 100).toFixed(3)}%`,
    text: `${bytes(size)} a piece`,
  };
}

const x = (step: number): number => ((step - FIRST) / SPAN) * 1000;
const y = (ms: number): number => TOP - Math.min(ms, TOP);

/** Grey for the bytes, purple for the calls on top of them, and the line they add up to: dashed and pale where nothing was timed. */
function areas(): string {
  const base = y(BYTES).toFixed(1);
  const line = (a: number, b: number) => Array.from({ length: Math.ceil((b - a) * 8) + 1 }, (_, i) => Math.min(b, a + i / 8)).map((s) => `${x(s).toFixed(1)},${y(modelTime(2 ** s)).toFixed(1)}`).join(" ");
  const parts: [number, number, boolean][] = [[FIRST, 12, false], [12, 20, true], [20, LAST, false]];
  const svg = (cls: string, draw: (a: number, b: number, timed: boolean) => string) =>
    `<svg class="${cls}" viewBox="0 0 1000 ${TOP}" preserveAspectRatio="none" aria-hidden="true">${parts.map((p) => draw(...p)).join("")}</svg>`;
  return svg("ps-bytes", (a, b, timed) => `<rect x="${x(a)}" y="${base}" width="${x(b) - x(a)}" height="${TOP - Number(base)}" fill="currentColor" fill-opacity="${timed ? 0.28 : 0.14}"/>`)
    + svg("ps-calls", (a, b, timed) => `<path d="M${x(a)},${base} L${line(a, b)} L${x(b)},${base} Z" fill="currentColor" fill-opacity="${timed ? 0.6 : 0.3}"/>`)
    + svg("ps-line", (a, b, timed) => `<polyline points="${line(Math.max(a, TOPS), b)}" fill="none" stroke="currentColor" stroke-width="1.4" vector-effect="non-scaling-stroke"${timed ? "" : ' stroke-dasharray="4 4"'}/>`);
}

const points = (): string =>
  MEASURED.map((m) => {
    const extra = m.size > L2 ? `<i class="ps-extra" style="left:${left(m.size)};bottom:${up(modelTime(m.size))};height:${up(m.ms - modelTime(m.size))}"></i>` : "";
    return `${extra}<i class="ps-range" style="left:${left(m.size)};bottom:${up(m.min)};height:${up(m.max - m.min)}"></i><i class="ps-dot" style="left:${left(m.size)};bottom:${up(m.ms)}"></i>`;
  }).join("");

const ticks = (steps: number[]): string => steps.map((s) => `<span style="left:${left(2 ** s)}">${bytes(2 ** s)}</span>`).join("");
const every = (from: number, to: number): number[] => Array.from({ length: (to - from) / 5 + 1 }, (_, i) => from + i * 5);

export function render(): string {
  const s = say(START.step, START.pieces);
  const lost = modelTime(4194304);
  return `<div class="ps-body" style="--at:${s.left};--shift:${s.shift}">
<p class="ps-head">Time to stream 1 GiB, ms</p>
<div class="ps-plot" data-part="plot">
${[0, 100, 200, 300, 400].map((v) => `<span class="ps-y" style="bottom:${up(v)}">${v}</span>`).join("")}
${areas()}
<i class="ps-l2" style="left:${left(L2)}"></i><span class="ps-l2-name" style="left:${left(L2)}">2 MiB L2</span>
${points()}
<span class="ps-label ps-off" style="left:0.4rem;top:0">↑ ${(modelTime(2 ** FIRST) / 1000).toFixed(0)} s at ${2 ** FIRST} B</span>
<span class="ps-label ps-on-calls" style="left:0.4rem;bottom:52%">making<br>the calls</span>
<span class="ps-label" style="left:0.4rem;bottom:12%">copying and adding up the bytes</span>
<span class="ps-label ps-on-extra" style="left:${left(2 ** 23.7)};bottom:${up(MEASURED[6].ms - 12)}">${Math.round(MEASURED[6].ms - lost)} ms more</span>
</div>
<input type="range" name="size" min="${FIRST}" max="${LAST}" step="1" value="${START.step}" disabled aria-label="Size of a piece" aria-valuetext="${s.text}">
<div class="ps-ruler" aria-hidden="true"><b>size of one piece</b>${ticks(every(10, 30))}</div>
<div class="ps-marks" aria-hidden="true"><span style="left:${left(119)}">CSV row</span><span style="left:${left(128e6)}">Parquet row group</span></div>
<div class="ps-ruler ps-held" aria-hidden="true"><b data-part="held-name">${held(START.pieces)}</b><div class="ps-slide">${ticks(every(10, 40))}</div></div>
<i class="ps-mark" aria-hidden="true"></i>
</div>
<dl class="ps-say" aria-live="polite">
<div><dt>one piece</dt><dd data-part="piece">${s.piece}</dd></div>
<div><dt>reads for 1 GiB</dt><dd data-part="calls">${s.calls}</dd></div>
<div><dt>time<span data-part="from">, ${s.from}</span></dt><dd data-part="time">${s.time}</dd></div>
<div><dt>memory held</dt><dd data-part="memory">${s.memory}</dd></div>
</dl>
<fieldset class="ps-count"><legend>Pieces held at once</legend>${PIECES.map((n) => `<label><input type="radio" name="pieces" value="${n}"${n === START.pieces ? " checked" : ""} disabled>${n}</label>`).join("")}</fieldset>`;
}

