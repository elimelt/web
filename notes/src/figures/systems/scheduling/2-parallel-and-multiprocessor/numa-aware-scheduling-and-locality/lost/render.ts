// The figure's markup, the same at build time and in the browser.

import { type Plan, type Terms, awayRate, best, breakEven, copyCost, lost, slowdown } from "./model.ts";
import { FRAMES, type Frame, X, Y, axes, label, line, n1, secs } from "./plot.ts";

export interface State extends Terms {
  /** Seconds the home core stays busy. */
  L: number;
}
export const START: State = { f: 0.5, r: 1.8, gb: 16, speed: 3.7, other: false, L: 5 };
export const SIZES = [1, 2, 4, 8, 16, 32, 64];
export const X_MAX = 40;

export const NAMES: Record<Plan, string> = { stay: "stay, share the core", away: "go, leave the memory", copy: "go, copy the memory" };
/** Width of the longest name in the drawing's units. */
const LABEL = 138;
const PLANS: Plan[] = ["stay", "away", "copy"];

const frame = (size: "wide" | "narrow"): Frame => ({ ...FRAMES[size], xMax: X_MAX, yMax: 20, xStep: 10, yStep: 5 });

function chart(s: State, size: "wide" | "narrow"): string {
  const f = frame(size);
  const end = (p: Plan) => lost(s, p, X_MAX);
  const steep = end("away") > end("stay");
  const lines = PLANS.map((p) => {
    // A line that leaves through the top is cut there.
    const x = end(p) > f.yMax && p !== "copy" ? (X_MAX * f.yMax) / end(p) : X_MAX;
    if (p === "copy" && end(p) > f.yMax) return label("ln-copy", X(f, 0) + 6, Y(f, f.yMax) + 16, `${NAMES.copy}: ${secs(end(p))} s, off the chart`, "start");
    const near = p !== "stay" && !steep && Math.abs(end("away") - end("copy")) < 1.6;
    const low = near && (p === "copy" ? end("copy") <= end("away") : end("away") < end("copy"));
    let y = Y(f, Math.min(end(p), f.yMax)) + (p === "stay" && steep ? 74 : low ? 18 : -7);
    // Close under the steeper line there is no room above: the name goes right below its own line, clear of the third.
    if (p === "away" && !steep && Math.min(end("stay"), f.yMax) - end("away") < 6) {
      y = Y(f, lost(s, p, X_MAX - (LABEL * f.xMax) / (f.w - f.left - f.right))) + 14;
      if (Math.abs(y - 4 - Y(f, end("copy"))) < 14) y += 24;
    }
    return line(f, `ln-${p}`, p === "copy" ? [[0, end(p)], [X_MAX, end(p)]] : [[0, 0], [x, lost(s, p, x)]]) + label(`ln-${p}`, X(f, x), y, NAMES[p]);
  }).join("");
  const at = X(f, s.L);
  const dots = PLANS.map((p) => {
    const v = lost(s, p, s.L);
    return v > f.yMax ? "" : `<circle class="ln-${p}" cx="${n1(at)}" cy="${n1(Y(f, v))}" r="4.5" />`;
  }).join("");
  return `<svg class="np-${size}" viewBox="0 0 ${f.w} ${f.h}" aria-hidden="true">${axes(f, "seconds the home core stays busy")}<line class="np-now" x1="${n1(at)}" x2="${n1(at)}" y1="${f.top}" y2="${f.h - f.bottom}" />${lines}${dots}</svg>`;
}

/** Which plan loses least, along the time axis. */
function strip(s: State): string {
  const b = Math.min(breakEven(s), X_MAX);
  const first = best(s, 1e-9);
  const pct = (100 * b) / X_MAX;
  const cell = (p: Plan, w: number) => (w < 0.5 ? "" : `<span class="ln-${p}" style="flex-basis:${n1(w)}%">${w > 34 ? NAMES[p] : ""}</span>`);
  return cell(first, pct) + cell("copy", 100 - pct);
}

export function parts(s: State): Record<string, string> {
  const win = best(s, s.L);
  const rent = awayRate(s) <= 0.5 ? "away" : "stay";
  const rate = Math.min(awayRate(s), 0.5);
  const b = breakEven(s);
  return {
    chart: chart(s, "wide") + chart(s, "narrow"),
    strip: strip(s),
    busy: `${s.L} s`,
    rows: PLANS.map((p) => `<li class="ln-${p}${p === win ? " ln-best" : ""}"><i></i><span>${NAMES[p]}</span><b>${secs(lost(s, p, s.L))} s lost</b></li>`).join(""),
    f: `${Math.round(100 * s.f)}%`,
    r: `${n1(s.r)}&times;`,
    gb: `${s.gb} GB`,
    speed: `${n1(s.speed)} GB/s`,
    sum:
      `<p>One second of work at home takes <b>${slowdown(s.f, s.r).toFixed(2)} s</b> away from the memory, so each second away loses <b>${awayRate(s).toFixed(2)} s</b>. Sharing the core loses 0.50 s.</p>` +
      `<p>Copying the memory loses the least if the core stays busy longer than</p><p class="ln-eq"><span>${s.other ? `${copyCost(s).toFixed(2)} s lost during the copy` : `(${s.gb} GB &divide; ${n1(s.speed)} GB/s)`}</span> <span>&divide; ${rate.toFixed(3)}</span> <span>= <b>${Number.isFinite(b) ? `${secs(b)} s` : "any time"}</b></span></p>${rent === "stay" ? `<p class="ln-note">Sharing the core loses less here than leaving the memory at home.</p>` : ""}`,
  };
}

const slider = (name: string, words: string, min: number, max: number, step: number, value: number, shown: string): string =>
  `<label><span>${words}</span> <output data-part="${name}-out">${shown}</output><input type="range" name="${name}" min="${min}" max="${max}" step="${step}" value="${value}" disabled /></label>`;

export function render(s: State = START): string {
  const p = parts(s);
  return `<div class="np-plot"><div data-part="chart">${p.chart}</div>
<input class="np-axis" type="range" name="L" min="0" max="${X_MAX}" step="1" value="${s.L}" aria-label="Seconds the home core stays busy" disabled />
<div class="ln-strip" data-part="strip" aria-hidden="true">${p.strip}</div></div>
<p class="ln-busy">If the home core stays busy for <output data-part="busy">${p.busy}</output></p>
<ul class="ln-rows" data-part="rows">${p.rows}</ul>
<div class="ln-terms">${slider("f", "Time at home spent waiting for memory", 0, 100, 5, 100 * s.f, p.f)}${slider("r", "Time of a remote miss, relative to local", 1, 3, 0.1, s.r, p.r)}${slider("gb", "Memory to copy", 0, SIZES.length - 1, 1, SIZES.indexOf(s.gb), p.gb)}${slider("speed", "Copy speed", 2, 12, 0.1, s.speed, p.speed)}</div>
<label class="ln-other"><input type="checkbox" name="other"${s.other ? " checked" : ""} disabled /> Another core does the copying, and the thread keeps running</label>
<div class="ln-sum" data-part="sum" aria-live="polite">${p.sum}</div>`;
}
