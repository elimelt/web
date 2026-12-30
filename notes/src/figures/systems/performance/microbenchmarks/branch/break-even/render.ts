// Markup for the break-even plot: share of elements that pass across, ns per
// element up. Lines are an SVG stretched over the stage, words are HTML.

import { RECORDED, penalty, scale, verdict, type Timings } from "./model.ts";

const W = 1000;
const H = 500;
const pc = (v: number): string => `${Number((100 * v).toFixed(2))}%`;
const trim = (v: number): string => String(Number(v.toPrecision(3)));
const percent = (v: number): string => `${(100 * v).toFixed(1)}%`;

/** Everything that moves, as path data and as places in percent. */
export function areas(t: Timings) {
  const top = 3.5 * scale(t);
  const X = (p: number): number => Number((p * W).toFixed(1));
  const Y = (ns: number): number => Number((H - (ns / top) * H).toFixed(1));
  const up = (ns: number): string => pc(ns / top);
  const v = verdict(t);
  const tent = `M0 ${Y(t.right)}L${W / 2} ${Y(t.half)}L${W} ${Y(t.right)}`;
  const m = Y(t.mask);
  let saves = "";
  let wastes = "";
  if (v.kind === "between") {
    const [a, b] = [X(v.tie), X(1 - v.tie)];
    saves = `M${a} ${m}L${W / 2} ${Y(t.half)}L${b} ${m}Z`;
    wastes = `M0 ${m}L${a} ${m}L0 ${Y(t.right)}ZM${W} ${m}L${b} ${m}L${W} ${Y(t.right)}Z`;
  } else if (v.kind !== "flat") {
    const all = `${tent}L${W} ${m}L0 ${m}Z`;
    if (v.kind === "mask") saves = all;
    else wastes = all;
  }
  const tie = v.kind === "between" ? v.tie : v.kind === "mask" ? 0 : 0.5;
  return {
    paths: { tent, saves, wastes, mask: `M0 ${m}L${W} ${m}`, floor: `M0 ${Y(t.right)}L${W} ${Y(t.right)}` },
    dots: { right: up(t.right), half: up(t.half), maskdot: up(t.mask) },
    ticks: [0, 1, 2, 3].map((n) => ({ at: up(n * scale(t)), words: String(n * scale(t)) })),
    tie,
    between: v.kind === "between",
    flat: v.kind === "flat",
    /** The foot of each drop line, as high as the mask. */
    drop: up(t.mask),
  };
}

export function result(t: Timings): string {
  const v = verdict(t);
  if (v.kind === "flat") return "Random order costs nothing extra. Is there a branch in the binary at all?";
  const cost = `One wrong guess costs <b>${trim(penalty(t))} ns</b>. `;
  if (v.kind !== "between") return `${cost}The ${v.kind} is faster at every share.`;
  return `${cost}The mask is faster when <b>${percent(v.tie)}</b> to <b>${percent(1 - v.tie)}</b> pass.`;
}

export const ticks = (t: Timings): string => areas(t).ticks.map((k) => `<span style="bottom:${k.at}">${k.words}</span>`).join("");

/** On which side of its mark each label goes: the highest above, the lowest below, the middle one where there is more room. */
export function sides(t: Timings): { right: boolean; half: boolean; maskdot: boolean } {
  const [low, mid, high] = Object.entries({ right: t.right, maskdot: t.mask, half: t.half }).sort((a, b) => a[1] - b[1]);
  const above = { [low[0]]: false, [mid[0]]: high[1] - mid[1] >= mid[1] - low[1], [high[0]]: true };
  return { right: above.right, half: above.half, maskdot: above.maskdot };
}

/** Styles for the parts that are placed, by the name of the part. */
export function places(t: Timings): Record<string, Record<string, string>> {
  const a = areas(t);
  const side = pc(a.tie);
  const above = sides(t);
  const label = (up: boolean): string => (up ? "-1.7rem" : "0.45rem");
  // A label under a mark close to zero needs room above the strip.
  const lowest = Math.min(t.right, t.half, t.mask) / (3.5 * scale(t));
  const drop = (edge: "left" | "right") => ({ [edge]: side, height: a.drop, display: a.between ? "block" : "none" });
  return {
    right: { bottom: a.dots.right, "--label": label(above.right) },
    half: { bottom: a.dots.half, "--label": label(above.half) },
    maskdot: { bottom: a.dots.maskdot, "--label": label(above.maskdot) },
    left: drop("left"),
    far: drop("right"),
    strip: { "--tie": side, "margin-top": lowest < 0.08 ? "1.5rem" : "0", visibility: a.flat ? "hidden" : "visible" },
  };
}
const style = (s: Record<string, string>): string => Object.entries(s).map(([k, v]) => `${k}:${v}`).join(";");

export function render(): string {
  const t = RECORDED;
  const a = areas(t);
  const p = places(t);
  const path = (name: keyof typeof a.paths): string => `<path data-part="p-${name}" class="be-${name}" d="${a.paths[name]}" vector-effect="non-scaling-stroke"/>`;
  const field = (name: keyof Timings, words: string): string =>
    `<label><i class="be-dot be-dot-${name}"></i><span>${words}</span><input type="number" name="${name}" value="${t[name]}" min="0" max="999" step="0.05" inputmode="decimal" disabled></label>`;
  const share = "tie" in verdict(t) ? a.tie : 0;
  return `<div class="be-fields">${field("right", "branch, guessed right")}${field("half", "branch, half wrong")}${field("mask", "mask")}</div>
<div class="be-plot"><span class="be-unit">ns per element</span><div class="be-rows" data-part="rows" aria-hidden="true">${ticks(t)}</div>
<div class="be-stage">
<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${path("saves")}${path("wastes")}${path("floor")}${path("tent")}${path("mask")}</svg>
<span class="be-drop" data-part="left" style="${style(p.left)}"><b data-part="low">${percent(share)}</b></span>
<span class="be-drop be-far" data-part="far" style="${style(p.far)}"><b data-part="high">${percent(1 - share)}</b></span>
<span class="be-at" data-part="right" style="${style(p.right)}"><i class="be-dot be-dot-right"></i><em>branch, guessed right</em></span>
<span class="be-at" data-part="half" style="${style(p.half)}"><i class="be-dot be-dot-half"></i><em>branch, random order</em></span>
<span class="be-at" data-part="maskdot" style="${style(p.maskdot)}"><i class="be-dot be-dot-mask"></i><em>mask</em></span>
</div>
<div class="be-strip" data-part="strip" style="${style(p.strip)}" aria-hidden="true"><span>branch</span><span>mask</span><span>branch</span></div>
<div class="be-ticks" aria-hidden="true"><span style="left:0">0%</span><span style="left:25%">25%</span><span style="left:50%">50%</span><span style="left:75%">75%</span><span style="left:100%">100%</span></div>
<p class="be-axis">share of elements that pass, in random order</p></div>
<p class="be-result" data-part="result" aria-live="polite">${result(t)}</p>`;
}
