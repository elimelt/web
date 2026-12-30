// The disc with its ten rings, and beside it the slices of random(), where each
// lands on the radius, and how dense the points are along the radius.

import { POWER, SLICES, crowding, density, edges, heights, points } from "./model.ts";

const n = (v: number): string => v.toFixed(1);
// The plot on the right.
const LEFT = 16;
const WIDE = 288;
const BASE = 184;
const UNIT = 52;
// Where the slices start on their way down to random(): below the labels.
const UNDER = BASE + 20;
const FROM = 244;
const x = (r: number): number => LEFT + WIDE * r;

const kind = (slice: number): string => (slice === 0 ? "in" : slice === SLICES - 1 ? "out" : slice % 2 ? "odd" : "even");
const KINDS = ["even", "odd", "in", "out"];

export interface View {
  code: string;
  ratio: string;
  say: string;
  /** Path data by part name. */
  paths: Record<string, string>;
}

export function view(power: number): View {
  const e = edges(power);
  const h = heights(power);
  const paths: Record<string, string> = { rings: "", dots: "", dotsin: "", dotsout: "", curve: "" };
  for (const k of KINDS) paths[k] = "";
  for (const r of e.slice(1)) paths.rings += `M${n(-100 * r)} 0a${n(100 * r)} ${n(100 * r)} 0 1 0 ${n(200 * r)} 0a${n(100 * r)} ${n(100 * r)} 0 1 0 ${n(-200 * r)} 0`;
  for (const { u, angle } of points) {
    const r = 100 * u ** power;
    const slice = Math.min(SLICES - 1, Math.floor(u * SLICES));
    paths[slice === 0 ? "dotsin" : slice === SLICES - 1 ? "dotsout" : "dots"] += `M${n(r * Math.cos(angle))} ${n(r * Math.sin(angle))}h0`;
  }
  for (let k = 0; k < SLICES; k++) {
    const [a, b, c, d] = [x(e[k]), x(e[k + 1]), x((k + 1) / SLICES), x(k / SLICES)].map(n);
    paths[kind(k)] += `M${a} ${BASE}V${n(BASE - UNIT * h[k])}H${b}V${BASE}ZM${a} ${UNDER}H${b}L${c} ${FROM}V${FROM + 12}H${d}V${FROM}Z`;
  }
  for (let i = 0; i <= 60; i++) paths.curve += `${i ? "L" : "M"}${n(x(i / 60))} ${n(BASE - UNIT * density(power, Math.max(i / 60, 1e-4)))}`;
  const ratio = crowding(power);
  const about = (v: number) => (v >= 9.95 ? `${Math.round(v)}` : v.toFixed(1).replace(/\.0$/, ""));
  return {
    code: power.toFixed(2),
    ratio: ratio > 1.04 ? `${about(ratio)} : 1` : ratio < 0.96 ? `1 : ${about(1 / ratio)}` : "1 : 1",
    say: `power ${power.toFixed(2)}, ${ratio > 1.04 ? `center ${about(ratio)} times as crowded as the edge` : ratio < 0.96 ? `edge ${about(1 / ratio)} times as crowded as the center` : "evenly crowded"}`,
    paths,
  };
}

const ends = (y: number, name: string): string => `<text x="${LEFT}" y="${y}">0</text><text x="${LEFT + WIDE / 2}" y="${y}" text-anchor="middle">${name}</text><text x="${LEFT + WIDE}" y="${y}" text-anchor="end">1</text>`;

export function render(): string {
  const v = view(POWER.start);
  const path = (name: string, cls = name) => `<path class="dr-${cls}" data-part="${name}" d="${v.paths[name]}"/>`;
  return `<label class="dr-code"><code>radius = random() ** <output data-part="code">${v.code}</output></code><input type="range" name="power" min="${POWER.min}" max="${POWER.max}" step="${POWER.step}" value="${POWER.start}" aria-label="Power" aria-valuetext="${v.say}" disabled></label>
<div class="dr-pair"><div>
<svg viewBox="-103 -103 206 206" role="img" aria-label="A disc with 1,000 points and ten rings, each of which holds about 100 of them">${path("rings")}${path("dots")}${path("dotsin")}${path("dotsout")}</svg>
<p>Points per area, <b class="dr-tin">center</b> to <b class="dr-tout">edge</b>: <output data-part="ratio">${v.ratio}</output></p>
</div><div>
<svg viewBox="0 0 320 276" role="img" aria-label="Ten equal slices of the random number, the part of the radius that each one lands on, and above it a bar whose area is a tenth">
${KINDS.map((k) => path(k)).join("")}${path("curve")}
<path class="dr-axis" d="M${LEFT} ${BASE}H${LEFT + WIDE}M${LEFT} ${BASE - UNIT}h-5M${LEFT} ${BASE - 2 * UNIT}h-5M${LEFT} ${BASE - 3 * UNIT}h-5"/>
<g class="dr-text">${[1, 2, 3].map((d) => `<text x="${LEFT - 8}" y="${BASE - d * UNIT + 4}" text-anchor="end">${d}</text>`).join("")}<text x="${LEFT + 8}" y="12">density of the distance</text>${ends(BASE + 14, "distance from the center")}${ends(FROM + 26, "random()")}</g></svg>
</div></div>`;
}
