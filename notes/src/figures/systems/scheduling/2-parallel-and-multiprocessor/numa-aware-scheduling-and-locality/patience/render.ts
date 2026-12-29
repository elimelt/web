import { type Terms, breakEven, copyCost } from "../lost/model.ts";
import { FRAMES, type Frame, X, Y, axes, label, line, n1, secs } from "../lost/plot.ts";
import { knowingLoses, ruleLoses, scanPass, secondPass, worst } from "./model.ts";

export const TERMS: Terms = { f: 0.5, r: 1.8, gb: 16, speed: 3.7 };
export const X_MAX = 40;
export interface State {
  /** Seconds away before the memory is copied. */
  wait: number;
  /** The lowest worst case found so far. */
  low: number;
  /** Marks when Linux moves the pages, by its source. */
  linux: boolean;
}
export const START: State = { wait: 3, low: Infinity, linux: false };
/** When the first and the second pass over the memory end, at the earliest. */
export const LINUX = [scanPass(TERMS.gb), scanPass(TERMS.gb) + secondPass(TERMS.gb)];

/** Two places below 1 s, so that a reader who divides gets the ratio shown. */
const exact = (v: number): string => (v < 1 ? v.toFixed(2) : secs(v));
const times = (v: number): string => (Number.isFinite(v) ? `${v < 10 ? v.toFixed(1) : Math.round(v)}&times;` : "any number of times");

function chart(s: State, size: "wide" | "narrow"): string {
  const f: Frame = { ...FRAMES[size], xMax: X_MAX, yMax: 20, xStep: 10, yStep: 5 };
  const b = breakEven(TERMS);
  const w = s.wait;
  const after = ruleLoses(TERMS, w, w);
  const could = knowingLoses(TERMS, w);
  const x = X(f, w);
  const right = w < X_MAX * 0.55;
  const band = s.linux
    ? `<rect class="pt-linux" x="${n1(X(f, LINUX[0]))}" width="${n1(X(f, LINUX[1]) - X(f, LINUX[0]))}" y="${f.top}" height="${f.h - f.top - f.bottom}" />` +
      label("pt-linux-words", X(f, LINUX[0]) + 6, Y(f, 18.6), "Linux moves the pages", "start")
    : "";
  return `<svg class="np-${size}" viewBox="0 0 ${f.w} ${f.h}" aria-hidden="true">${axes(f, "seconds the home core stays busy")}${band}
${line(f, "pt-knew", [[0, 0], [b, knowingLoses(TERMS, b)], [X_MAX, knowingLoses(TERMS, X_MAX)]])}${label("pt-knew", X(f, X_MAX), Y(f, knowingLoses(TERMS, X_MAX)) + 18, "if you had known")}
${line(f, "pt-away", [[0, 0], [w, after - copyCost(TERMS)]])}<line class="pt-jump" x1="${n1(x)}" x2="${n1(x)}" y1="${n1(Y(f, after - copyCost(TERMS)))}" y2="${n1(Y(f, after))}" />
${line(f, "pt-copy", [[w, after], [X_MAX, after]])}
<circle class="pt-dot" cx="${n1(x)}" cy="${n1(Y(f, after))}" r="5" /><circle class="pt-knew" cx="${n1(x)}" cy="${n1(Y(f, could))}" r="5" />
${label("pt-copy", right ? X(f, X_MAX) : X(f, w) - 8, Y(f, after) - 8, right ? "your rule, after the copy" : "your rule")}</svg>`;
}

export function parts(s: State): Record<string, string> {
  const w = s.wait;
  const ratio = worst(TERMS, w);
  return {
    chart: chart(s, "wide") + chart(s, "narrow"),
    say: `<p>Stay away for <b>${w} s</b>, then copy.</p><p>The worst moment for the home core to become free is right after that. Then you have lost <b class="pt-copy">${exact(ruleLoses(TERMS, w, w))} s</b>, and <b class="pt-knew">${exact(knowingLoses(TERMS, w))} s</b> would have been enough.</p>`,
    ratio: `<b>${times(ratio)}</b> the loss of someone who knew<span>${Number.isFinite(s.low) ? `lowest you have found: ${times(s.low)}` : ""}</span>`,
  };
}

export function render(s: State = START): string {
  const p = parts(s);
  return `<div class="np-plot"><div data-part="chart">${p.chart}</div>
<input class="np-axis" type="range" name="wait" min="0" max="${X_MAX}" step="1" value="${s.wait}" aria-label="Seconds away before copying the memory" disabled /></div>
<div class="pt-say" data-part="say">${p.say}</div><p class="pt-ratio" data-part="ratio" aria-live="polite">${p.ratio}</p>`;
}
