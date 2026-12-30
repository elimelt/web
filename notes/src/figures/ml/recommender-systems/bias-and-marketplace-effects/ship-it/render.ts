// Markup for the ShipIt figure: the log as a grid of rows, what an estimator
// makes of it, and after the reader's call the rows that carried it.

import { count } from "#lib/format.ts";
import { EPS, FIRST, ROWS, old, label, models, pictures, read, round, truth, type Call, type Grade, type Kind, type Round, type Row } from "./model.ts";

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
  r.log.forEach((row, i) => {
    const kind = r.reading.kinds[i];
    const grow = kind === "new" ? pitch * 0.45 : 0;
    const side = pitch * 0.8 + 2 * grow;
    const x = (i % columns) * pitch + pitch * 0.1 - grow;
    const y = Math.floor(i / columns) * pitch + pitch * 0.1 - grow;
    const key = `si-${kind} ${row.right ? "si-right" : "si-missed"}`;
    path[key] = `${path[key] ?? ""}M${+x.toFixed(1)} ${+y.toFixed(1)}h${+side.toFixed(1)}v${+side.toFixed(1)}h-${+side.toFixed(1)}z`;
  });
  const order: Kind[] = ["same", "old", "new"];
  const drawn = order.flatMap((k) => ["si-right", "si-missed"].map((x) => `si-${k} ${x}`)).filter((k) => path[k]);
  const right = r.log.filter((x) => x.right).length;
  return `<svg viewBox="-4 -4 608 ${(r.n / columns) * pitch + 8}" role="img" aria-label="${many(r.n, "row")}, the choice shown was right in ${count(right)}">${drawn.map((k) => `<path class="${k}" d="${path[k]}"/>`).join("")}</svg>`;
}

export function keyHtml(r: Round, open: boolean): string {
  const n = (k: Kind) => count(r.reading.kinds.filter((x) => x === k).length);
  if (!open) {
    const right = r.log.filter((x) => x.right).length;
    return `<span><i class="si-k-right"></i>the choice shown was right, ${count(right)}</span><span><i class="si-k-missed"></i>wrong, ${count(r.n - right)}</span>`;
  }
  return `<span><i class="si-k-same"></i>both models choose the same, ${n("same")}</span><span><i class="si-k-old"></i>they differ, ${n("old")}</span><span><i class="si-k-new"></i>they differ and the new one’s choice was shown, <b>${n("new")}</b></span>`;
}

export function estimateHtml(r: Round, open: boolean): string {
  const { gain, half, effective } = r.reading;
  const t = truth[r.which];
  const mark = open ? `<span class="si-truth" style="left:${at(t).toFixed(2)}%"><b>truth ${points(t)}</b></span>` : "";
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

const WORD: Record<Grade, string> = { right: "Right", luck: "Right, by luck", wrong: "Wrong" };

export function verdictHtml(r: Round, call: Call | null, grade: Grade | null): string {
  const { own, gain } = r.reading;
  const blind = own.length === 0;
  const isBetter = r.which === "better";
  const fact = isBetter ? `it was the better model, up ${truth.better.toFixed(1)} points.` : `it was the worse model, down ${Math.abs(truth.worse).toFixed(1)}.`;
  const lead = call === "unknown" ? (blind ? `<b>Right.</b> And ${fact}` : `<b>It could.</b> And ${fact}`) : grade ? `<b>${WORD[grade]}:</b> ${fact}` : `<b>${fact[0].toUpperCase()}${fact.slice(1)}</b>`;
  const hits = own.filter((x) => x.right).length;
  const why = blind
    ? `No row shows a choice that only the new model makes. ${sameForOther(r) ? `For the ${isBetter ? "worse" : "better"} model the same log would also say ${points(gain)}.` : "Nothing in the log speaks for it or against it."}`
    : `In ${many(own.length, "row")} the old system happened to show the new model’s own choice, ${own.length === 1 ? (hits ? "and it was right" : "and it was wrong") : `right ${hits} time${hits === 1 ? "" : "s"}`}. ${own.length === 1 ? "That row" : "Each"} counts ${count(Math.round(1 / own[0].p))} times.`;
  return `<p>${lead} ${why}</p>${blind ? "" : rowsHtml(own, r)}`;
}

export const BUTTONS = `<button type="button" name="call" value="ship" disabled>Ship the new one</button><button type="button" name="call" value="keep" disabled>Keep the old one</button><button type="button" name="call" value="unknown" disabled>This log can’t say</button>`;
export const NEXT = `<button type="button" name="next">Next log</button>`;

export function recordHtml(grades: Grade[]): string {
  if (!grades.length) return "";
  const n = (g: Grade) => grades.filter((x) => x === g).length;
  const parts = [`${n("right")} right`, n("luck") ? `${n("luck")} by luck` : "", n("wrong") ? `${n("wrong")} wrong` : ""].filter(Boolean);
  return `<span class="si-marks" aria-hidden="true">${grades.slice(-12).map((g) => `<i class="si-${g}-call"></i>`).join("")}</span> ${parts.join(", ")}`;
}

export function boardHtml(r: Round, open: boolean, call: Call | null = null, grade: Grade | null = null): string {
  return `<div class="si-board${open ? " si-open" : ""}"><div class="si-log">${gridSvg(r)}<p class="si-key">${keyHtml(r, open)}</p></div>
<div class="si-side">${estimateHtml(r, open)}<div class="si-verdict" aria-live="polite">${open ? verdictHtml(r, call, grade) : ""}</div></div></div>`;
}

const pick = (name: string, values: number[], chosen: number, show: (x: number) => string, says: string): string =>
  `<select name="${name}" aria-label="${says}" disabled>${values.map((v) => `<option value="${v}"${v === chosen ? " selected" : ""}>${show(v)}</option>`).join("")}</select>`;

export function render(): string {
  const r = round(FIRST, 0.05, 1000);
  return `<div class="si-live"><p class="si-setting"><span>The old system answers at random in ${pick("eps", EPS, 0.05, (x) => `${100 * x}%`, "Share of random answers")} of cases.</span> <span>The log has ${pick("rows", ROWS, 1000, count, "Rows in the log")} rows.</span></p>
<div data-part="board">${boardHtml(r, false)}</div>
<div class="si-foot"><div class="si-calls" data-part="calls">${BUTTONS}</div><p class="si-record" data-part="record"></p></div></div>
<noscript><style>ship-it .si-live{display:none}</style>${boardHtml(r, true)}</noscript>`;
}
