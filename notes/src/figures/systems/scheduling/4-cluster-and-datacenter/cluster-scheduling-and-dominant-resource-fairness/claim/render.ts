// Search states a demand that may be false; builds state theirs truly.

import { angle, claimPays, demand, divide, usable, type Vec } from "../shared-box/model.ts";
import { bars, frame, handle, HEIGHT, names, pct, point, ray, rect, TOP, SIZE, WIDTH, LEFT } from "../shared-box/draw.ts";

export type Rule = "largest" | "market";
export const TRUTH: Vec = [1, 5];
export const BUILDS: Vec = [2, 1];
export const TRUE_ANGLE = angle(TRUTH);

export interface State {
  rule: Rule;
  claim: number;
}

export const RULES: { id: Rule; label: string }[] = [
  { id: "largest", label: "dominant share (DRF)" },
  { id: "market", label: "market prices (CEEI)" },
];

export const opening = (): State => ({ rule: "largest", claim: 56 });

export const granted = (s: State): [Vec, Vec] => {
  const [mine, theirs] = divide(s.rule, demand(s.claim), BUILDS);
  return [theirs, mine];
};
export const pays = (s: State): number => claimPays(s.rule, demand(s.claim), TRUTH, BUILDS);

const box = (held: Vec): string => {
  const [x, y] = point(1, held).map((v) => Number(v.toFixed(1)));
  return `M${x} ${TOP}H${LEFT + SIZE}V${y}H${x}Z`;
};

const truthful = (s: State): boolean => Math.abs(s.claim - TRUE_ANGLE) < 0.01;

export function scene(s: State): string {
  const held = granted(s);
  const use = usable(held[1], TRUTH);
  const honest = divide(s.rule, TRUTH, BUILDS)[0];
  const y = TOP + honest[1] * SIZE;
  const x = LEFT + SIZE - honest[0] * SIZE;
  return `<defs><pattern id="dq-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="dq-hatching" y2="6"/></pattern></defs>
${frame}${ray(0, BUILDS, "dq-ray", held[0])}${rect(0, held[0], "dq-held")}<path class="dq-useless" fill-rule="evenodd" d="${box(held[1])}${box(use)}"/>${rect(1, use, "dq-held")}${ray(1, demand(s.claim), "dq-ray", held[1])}${ray(1, TRUTH, "dq-truth")}<g class="dq-honest"><line x1="${(x - 9).toFixed(1)}" y1="${y.toFixed(1)}" x2="${LEFT + SIZE}" y2="${y.toFixed(1)}"/><text x="${LEFT + SIZE - 4}" y="${(y + 16).toFixed(1)}" text-anchor="end">with a true claim</text></g>${names}${bars(held)}`;
}

export function readout(s: State): string {
  const held = granted(s);
  const p = pays(s);
  const verdict = truthful(s) ? "True claim." : p > 1.005 ? "The false claim increases the work done." : p < 0.995 ? "The false claim reduces the work done." : "The false claim changes nothing.";
  const waste = held[1][0] - usable(held[1], TRUTH)[0];
  const spare = held[1][1] - usable(held[1], TRUTH)[1];
  const idle = waste > 0.005 ? ` It also holds ${pct(waste)} of the CPUs that it can’t use.` : spare > 0.005 ? ` It also holds ${pct(spare)} of the memory that it can’t use.` : "";
  return `<p><b class="${p > 1.005 && !truthful(s) ? "dq-bad" : ""}">${verdict}</b> Search does ${pct(p)} of the work that it would with a true claim.${idle}</p>`;
}

/** Useful work against the claim, for every whole degree under the current rule. */
export function curve(s: State): string {
  const X = (d: number) => 30 + ((d - 4) / 82) * 306;
  const Y = (p: number) => 14 + ((1.4 - Math.min(Math.max(p, 0.2), 1.4)) / 1.2) * 84;
  const points = Array.from({ length: 83 }, (_, i) => `${X(i + 4).toFixed(1)},${Y(claimPays(s.rule, demand(i + 4), TRUTH, BUILDS)).toFixed(1)}`);
  const tx = X(TRUE_ANGLE).toFixed(1);
  return `<line class="dq-base" x1="30" x2="336" y1="${Y(1)}" y2="${Y(1)}"/><text x="26" y="${Y(1) + 4}" text-anchor="end">1</text><line class="dq-base" x1="${tx}" x2="${tx}" y1="8" y2="102"/>
<polyline class="dq-curve" points="${points.join(" ")}"/><circle class="dq-now" cx="${X(s.claim).toFixed(1)}" cy="${Y(pays(s)).toFixed(1)}" r="5"/>
<text x="30" y="118">claims more CPUs</text><text x="${tx}" y="118" text-anchor="middle">true claim</text>`;
}

export function render(): string {
  const s = opening();
  const buttons = RULES.map((r) => `<button type="button" name="rule" value="${r.id}" aria-pressed="${r.id === s.rule}" disabled>${r.label}</button>`).join("");
  return `<div class="dq-side"><div class="dq-rules" role="group" aria-label="How the cluster is divided"><span>Divide by</span> ${buttons}</div><div class="dq-readout" data-part="readout" aria-live="polite">${readout(s)}</div>
<svg class="dq-trail" viewBox="0 0 344 122" role="img" aria-label="Search’s useful work for every claim, relative to a true claim"><g data-part="curve">${curve(s)}</g></svg><p class="dq-cap">Search’s useful work for each claim, relative to a true claim. The dot is the current claim.</p><p class="dq-key"><i class="dq-dash"></i> what search needs</p></div>
<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" data-part="svg" role="group" aria-label="The cluster as a square. Search states a demand at the upper right. The part of its holding that it can’t use is hatched."><g data-part="scene">${scene(s)}</g>${handle(1, granted(s)[1], "what search claims to need", s.claim, "h1")}</svg>`;
}
