// Markup for the import bars. One slot of the width per tick, one row per
// level. An import that opened nothing is a line: it hangs below the bars if
// it leads back to a closed module, and rises through them if it leads to one
// still open.

import { ADDABLE, FILES, NAMES, START, added, moved, trace, type Trace } from "./model.ts";

const TICKS = NAMES.length * 2;
const PITCH = 40;
const BAR = 26;
const LANE = 5;
/** The deepest any added import can nest the modules, so the figure keeps its height. */
const ROWS = NAMES.length;

const x = (ticks: number): string => `${((ticks / TICKS) * 100).toFixed(3)}%`;
const y = (px: number): string => `${px}px`;

export const barStyle = (t: Trace, m: string): string => {
  const { open, close, depth } = t.spans[m];
  return `left:${x(open - 1)};width:${x(close - open + 1)};top:${y(depth * PITCH)}`;
};

export const CHART_HEIGHT = y(ROWS * PITCH);

export const barsHtml = (t: Trace): string => NAMES.map((m) => `<div class="ib-bar" data-module="${m}" style="${barStyle(t, m)}"><span>${m}</span></div>`).join("");

/** Where on the clock an import that opened nothing is drawn, clear of its bar's children. */
function leaves(t: Trace, i: number): number {
  const { from, after } = t.looks[i];
  const same = t.looks.filter((l) => l.from === from && l.after === after);
  const share = (same.indexOf(t.looks[i]) + 1) / (same.length + 1);
  const first = t.spans[from].open === after;
  const last = t.spans[from].close === after + 1;
  if (first && last) return after - 0.4 + share * 0.8;
  if (first) return after - 0.5 + share * 0.5;
  if (last) return after + share * 0.6;
  return after;
}

/** Lines to closed modules end below the last slot of the bar, where it has no children. */
function lands(t: Trace, i: number): number {
  const same = t.looks.filter((l) => l.to === t.looks[i].to && !l.loop);
  return t.spans[t.looks[i].to].close - 0.4 + (0.3 * same.indexOf(t.looks[i])) / Math.max(1, same.length - 1);
}

export function linesHtml(t: Trace): string {
  let lane = 0;
  const low = t.looks.filter((l) => !l.loop).length - 1;
  const step = Math.min(6, 7 / Math.max(1, low));
  return t.looks
    .map((look, i) => {
      const a = leaves(t, i);
      const [from, to] = [t.spans[look.from], t.spans[look.to]];
      if (look.loop) {
        const top = to.depth * PITCH + BAR;
        return `<div class="ib-up" style="left:${x(a)};top:${y(top)};height:${y(from.depth * PITCH - top)}"></div>`;
      }
      const b = lands(t, i);
      const deepest = Math.max(...Object.values(t.spans).filter((s) => s.open - 1 < a && s.close > b).map((s) => s.depth));
      const floor = deepest * PITCH + BAR + LANE + step * (low - lane++);
      const part = (side: string, left: number, right: number, depth: number) => {
        const top = depth * PITCH + BAR;
        return `<div class="ib-${side}" style="left:${x(left)};width:${x(right - left)};top:${y(top)};height:${y(floor - top)}"></div>`;
      };
      const middle = (a + b) / 2;
      return part("back", b, middle, to.depth) + part("out", middle, a, from.depth);
    })
    .join("");
}

const arrow = (u: string, v: string): string => `<code class="ib-edge">${u} → ${v}</code>`;

export function readoutHtml(t: Trace, state: string): string {
  const closed = t.looks.filter((l) => !l.loop);
  const open = t.looks.filter((l) => l.loop);
  const undo = `<button type="button" class="ib-undo" data-undo="${state}">Undo</button>`;
  const change = !state ? "" : ` ${moved(t).length ? "The bars moved." : "No bar moved."} ${undo}`;
  return `<p><b>Closing order</b><span>${t.order.join(", ")}.${change}</span></p>
<p class="ib-to-closed"><b>Imports of a closed module</b><span>${closed.length ? closed.map((l) => arrow(l.from, l.to)).join(" ") : "none"}</span></p>
<p class="ib-to-open${open.length ? " ib-some" : ""}"><b>Imports of an open module</b><span>${open.length ? open.map((l) => `${arrow(l.from, l.to)} <span class="ib-loop">(cycle: ${[...l.loop!, l.to].join(" → ")})</span>`).join("<br>") : "none"}</span></p>`;
}

function fileHtml(m: string): string {
  const options = ADDABLE.filter((s) => s.startsWith(`${m}>`)).map((s) => `<option value="${s}">import ${s.split(">")[1]}</option>`);
  return `<div class="ib-file"><b>${m}.py</b>${FILES[m].map((v) => `<code>import ${v}</code>`).join("")}<label class="ib-add"><span aria-hidden="true">add…</span><select name="add" aria-label="Add an import to ${m}.py" disabled><option value="">add…</option>${options.join("")}</select></label></div>`;
}

export function render(state = ""): string {
  const t = trace(added(state) ?? FILES, START);
  return `<div class="ib-files">${NAMES.map(fileHtml).join("")}</div>
<div class="ib-chart" data-part="chart" role="img" aria-label="Each module as a bar from the moment it opens to the moment it closes. The lines are described below." style="height:${CHART_HEIGHT}"><div data-part="bars">${barsHtml(t)}</div><div data-part="lines">${linesHtml(t)}</div></div>
<p class="ib-axis">time</p>
<div class="ib-readout" data-part="readout" aria-live="polite">${readoutHtml(t, state)}</div>`;
}
