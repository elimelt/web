// Markup for the ShipIt figure: a log as a grid of rows, the IPS estimate from
// it beside the true gain, and the rows that show the new model's own answer.

import { count } from "#lib/format.ts";
import { EPS, FIRST, ROWS, old, label, models, pictures, read, round, truth, type Kind, type Round, type Row } from "./model.ts";

/** The axis of the estimate, in points. */
const LOW = -10;
const HIGH = 100;
const at = (x: number): number => ((Math.min(HIGH, Math.max(LOW, x)) - LOW) / (HIGH - LOW)) * 100;
export const points = (x: number, digits = 1): string => {
  const s = Math.abs(x).toFixed(digits);
  return Number(s) === 0 ? s : `${x < 0 ? "−" : "+"}${s}`;
};
const many = (n: number, one: string): string => `${count(n)} ${one}${n === 1 ? "" : "s"}`;

/** Rows in reading order, one square each. The rows that show the new model's own choice are drawn larger. */
export function gridSvg(r: Round): string {
  const [columns, pitch] = r.n > 1000 ? [100, 6] : [50, 12];
  const path: Record<string, string> = {};
  r.log.forEach((_, i) => {
    const kind = r.reading.kinds[i];
    const grow = kind === "new" ? pitch * 0.45 : 0;
    const side = pitch * 0.8 + 2 * grow;
    const x = (i % columns) * pitch + pitch * 0.1 - grow;
    const y = Math.floor(i / columns) * pitch + pitch * 0.1 - grow;
    path[kind] = `${path[kind] ?? ""}M${+x.toFixed(1)} ${+y.toFixed(1)}h${+side.toFixed(1)}v${+side.toFixed(1)}h-${+side.toFixed(1)}z`;
  });
  const order: Kind[] = ["same", "old", "new"];
  const drawn = order.filter((k) => path[k]);
  return `<svg viewBox="-4 -4 608 ${(r.n / columns) * pitch + 8}" role="img" aria-label="${many(r.n, "row")}, ${count(r.reading.own.length)} of them informative">${drawn.map((k) => `<path class="si-${k}" d="${path[k]}"/>`).join("")}</svg>`;
}

export function keyHtml(r: Round): string {
  const n = (k: Kind) => count(r.reading.kinds.filter((x) => x === k).length);
  return `<span><i class="si-k-same"></i>the models agree, ${n("same")}</span><span><i class="si-k-old"></i>they differ, and the new one’s answer was not shown, ${n("old")}</span><span><i class="si-k-new"></i>they differ, and the new one’s answer was shown, <b>${n("new")}</b></span>`;
}

export function estimateHtml(r: Round): string {
  const { gain, half, effective } = r.reading;
  const t = truth[r.which];
  const mark = `<span class="si-truth" style="left:${at(t).toFixed(2)}%"><b>true gain ${points(t)}</b></span>`;
  return `<div class="si-numbers"><p><small>Estimated gain, 95% interval</small><output>${points(gain)} <span>± ${half.toFixed(1)} points</span></output></p><p><small>Effective sample size</small><output>${count(Math.round(effective))} <span>of ${count(r.n)}</span></output></p></div>
<div class="si-axis" aria-hidden="true"><span class="si-zero" style="left:${at(0).toFixed(2)}%"></span><span class="si-range" style="left:${at(gain - half).toFixed(2)}%;width:${(at(gain + half) - at(gain - half)).toFixed(2)}%"></span><span class="si-dot" style="left:${at(gain).toFixed(2)}%"></span>${mark}</div>
<p class="si-ticks" aria-hidden="true">${[0, 25, 50, 75, 100].map((x) => `<span style="left:${at(x).toFixed(2)}%">${x ? points(x, 0) : "0"}</span>`).join("")}</p>`;
}

const picture = (image: number): string => {
  const cells = [...pictures[image]].map((c, i) => (c === "0" ? "" : `<rect x="${i % 8}" y="${Math.floor(i / 8)}" width="1.02" height="1.02" opacity="${(parseInt(c, 16) / 15).toFixed(2)}"/>`));
  return `<svg viewBox="0 0 8 8" role="img" aria-label="a handwritten ${label[image]}">${cells.join("")}</svg>`;
};

const SHOWN = 4;
function rowsHtml(rows: Row[], r: Round): string {
  const cards = rows.slice(0, SHOWN).map((x) => `<li>${picture(x.image)}<span>old: ${old[x.image]}<br><b>new: ${models[r.which][x.image]}</b><br>${x.right ? "right" : "wrong"}</span></li>`);
  const rest = rows.length - SHOWN;
  return `<ul class="si-rows">${cards.join("")}${rest > 0 ? `<li class="si-more">and ${count(rest)} more</li>` : ""}</ul>`;
}

const sameForOther = (r: Round): boolean => Math.abs(read(r.log, r.which === "better" ? "worse" : "better").gain - r.reading.gain) < 1e-9;

export function verdictHtml(r: Round): string {
  const { own, gain } = r.reading;
  const isBetter = r.which === "better";
  const model = isBetter ? `The new model is the better one, up ${truth.better.toFixed(1)} points.` : `The new model is the worse one, down ${Math.abs(truth.worse).toFixed(1)}.`;
  if (!own.length) {
    const same = sameForOther(r) ? ` The estimate for the ${isBetter ? "worse" : "better"} model from the same log is also ${points(gain)}.` : "";
    return `<p><b>${model}</b> No row shows an answer that only the new model gives.${same}</p>`;
  }
  const hits = own.filter((x) => x.right).length;
  const result = own.length === 1 ? (hits ? "It was right" : "It was wrong") : `It was right ${hits} time${hits === 1 ? "" : "s"}`;
  return `<p><b>${model}</b> ${many(own.length, "row")} show${own.length === 1 ? "s" : ""} an answer that only the new model gives. ${result}, and ${own.length === 1 ? "the row" : "each row"} has weight ${count(Math.round(1 / own[0].p))}.</p>${rowsHtml(own, r)}`;
}

export function boardHtml(r: Round): string {
  return `<div class="si-board"><div class="si-log">${gridSvg(r)}<p class="si-key">${keyHtml(r)}</p></div>
<div class="si-side">${estimateHtml(r)}<div class="si-verdict" aria-live="polite">${verdictHtml(r)}</div></div></div>`;
}

const pick = (name: string, values: number[], chosen: number, show: (x: number) => string, says: string): string =>
  `<select name="${name}" aria-label="${says}" disabled>${values.map((v) => `<option value="${v}"${v === chosen ? " selected" : ""}>${show(v)}</option>`).join("")}</select>`;

export function render(): string {
  const r = round(FIRST, 0.05, 1000);
  return `<p class="si-setting"><span>The old system answers at random in ${pick("eps", EPS, 0.05, (x) => `${100 * x}%`, "Share of random answers")} of cases.</span> <span>The log has ${pick("rows", ROWS, 1000, count, "Rows in the log")} rows.</span></p>
<div data-part="board">${boardHtml(r)}</div>
<p class="si-foot"><button type="button" name="next" disabled>Draw another log</button></p>`;
}
