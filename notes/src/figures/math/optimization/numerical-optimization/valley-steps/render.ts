// Markup of the valley: one slice per direction, all on the same scales, with
// where the walker is, has been, and would land next.

import { count } from "#lib/format.ts";
import { DIRECTIONS, GOAL, GONE, OPENING, SIZES, errors, land, merged, taken, trail, type State } from "./model.ts";

const W = 400, H = 116, FLOOR = 109; // the slice, in its own units
const REACH = 1.35; // errors the slice has room for
const X = (e: number) => W / 2 + (e / REACH) * (W / 2);
const Y = (e: number, h: number) => FLOOR - (0.5 * h * e * e * 60) / 50; // 60 units up at error 1, across
const COLOR = ["blue", "orange", "purple"];
const TRAIL = 40;

/** A number as HTML, short at any size. */
export function num(x: number): string {
  const a = Math.abs(x), sign = x < 0 ? "−" : "";
  if (a === 0) return "0";
  if (a >= 100) return sign + (a < 1e6 ? count(Math.round(a)) : power(a));
  if (a < 1e-4) return sign + power(a);
  return sign + String(Number(a.toPrecision(a < 0.1 ? 2 : 3)));
}
function power(a: number): string {
  const [m, e] = a.toExponential(1).split("e");
  return `${m} × 10<sup>${String(Number(e)).replace("-", "−")}</sup>`;
}

const inside = (e: number) => Math.abs(e) <= REACH - 0.05;
const ball = (e: number, h: number, cls: string) =>
  inside(e)
    ? `<circle class="${cls}" cx="${X(e).toFixed(1)}" cy="${(Y(e, h) - 5).toFixed(1)}" r="5"/>`
    : `<path class="${cls}" d="${e > 0 ? `M${W - 12} 14l10 8l-10 8z` : "M12 14l-10 8l10 8z"}"/>`;

function slice(s: State, i: number): string {
  const { h } = DIRECTIONS[i];
  const past = trail(s.runs, h, TRAIL);
  const now = past[past.length - 1];
  const next = land(now, s.next, h);
  const wall = Array.from({ length: 81 }, (_, k) => (k - 40) / 31).map((e) => `${X(e).toFixed(1)},${Y(e, h).toFixed(1)}`).join(" ");
  const clip = (e: number) => Math.max(-REACH, Math.min(REACH, e));
  const at = (e: number) => `${X(clip(e)).toFixed(1)} ${(Y(clip(e), h) - 5).toFixed(1)}`;
  // A hop is drawn if either end of it can be seen.
  const hop = (a: number, b: number) => (inside(a) || inside(b) ? `M${at(a)}L${at(b)}` : "");
  const shown = past.map((e) => `<circle class="vs-was" cx="${X(e).toFixed(1)}" cy="${(Y(e, h) - 5).toFixed(1)}" r="2.6"/>`).filter((_, k) => k < past.length - 1 && inside(past[k]));
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="vs-low" d="M${W / 2} 0V${H}"/><polyline class="vs-wall" points="${wall}"/><path class="vs-path" d="${past.slice(1).map((e, k) => hop(past[k], e)).join("")}"/>${shown.join("")}<path class="vs-hop" d="${hop(now, next)}"/>${ball(next, h, "vs-next")}${ball(now, h, "vs-now")}</svg>`;
}

export function rowsHtml(s: State): string {
  const e = errors(s);
  return DIRECTIONS.slice(0, s.dirs)
    .map((d, i) => {
      const next = land(e[i], s.next, d.h);
      const worse = Math.abs(next) > Math.abs(e[i]) ? ' class="vs-worse"' : "";
      return `<div class="vs-row" style="--dir:var(--c-${COLOR[i]})"><p class="vs-head"><span class="vs-name">${d.name}</span> <span class="vs-h">curvature ${d.h}</span> <span class="vs-e"><i class="vs-dot" aria-hidden="true"></i>error <b>${num(e[i])}</b></span> <span class="vs-to"><i class="vs-dot vs-ring" aria-hidden="true"></i>next error <span${worse}>${num(next)}</span></span></p>${slice(s, i)}</div>`;
    })
    .join("");
}

export const gone = (s: State): boolean => errors(s).some((x) => Math.abs(x) > GONE);
export const solved = (s: State): boolean => errors(s).every((x) => Math.abs(x) < GOAL);

export function scoreHtml(s: State): string {
  const n = taken(s.runs);
  if (!n) return "No steps taken yet.";
  const list = merged(s.runs);
  const words = list.slice(-6).map((r) => `${r.size}${r.times > 1 ? ` × ${count(r.times)}` : ""}`).join(", then ");
  const what = `<b>${count(n)} step${n > 1 ? "s" : ""}</b>: ${list.length > 6 ? "…, " : ""}${words}.`;
  if (gone(s)) return `${what} The error is past counting.`;
  if (!solved(s)) return what;
  return `${what} <span class="vs-done">${s.dirs === 2 ? "Both" : "All three"} errors are below ${GOAL}${n > s.dirs ? ", though fewer steps can do it" : ""}.</span>`;
}

export function render(s: State = OPENING): string {
  return `<div data-part="rows">${rowsHtml(s)}</div>
<p class="vs-scale" aria-hidden="true"><span>−1</span><span>lowest point</span><span>1</span></p>
<div class="vs-controls"><label class="vs-size"><span>Step size <output data-part="shown">${s.next}</output></span><input type="range" name="size" min="0" max="${SIZES.length - 1}" step="1" value="${SIZES.indexOf(s.next)}" aria-valuetext="${s.next}" disabled></label>
<span class="vs-buttons"><button type="button" name="once" disabled>Take the step</button><button type="button" name="many" disabled>Take it 100 times</button><button type="button" name="undo" disabled>Undo</button><button type="button" name="over" disabled>Start over</button></span></div>
<p class="vs-score" data-part="score" aria-live="polite">${scoreHtml(s)}</p>`;
}
