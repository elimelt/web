// Two wires under one fluid link: flow A has half by weight, ten others share the rest.
import { HALF, HALF_WEIGHTS } from "../link/cases.ts";
import { begunOnly, fluid, lowest, numbers, wire } from "../link/model.ts";
import { axisHtml, fluidHtml, spoken, wireHtml } from "../link/render.ts";

const f = fluid(HALF, HALF_WEIGHTS);
const n = numbers(HALF, {}, HALF_WEIGHTS);
const total = HALF.reduce((s, p) => s + p.size, 0);
export const plain = wire(HALF, lowest(n));
export const held = wire(HALF, begunOnly(n, f.start));

const row = (out: number[], text: string): string =>
  `<p class="fl-name" style="margin-top:0.8rem">${text}</p><div class="fl-wire" role="img" aria-label="${spoken(HALF, out)}">${wireHtml(HALF, null, out, total)}</div>`;

export const render = (): string => `<p class="fl-name">Fluid link: half for A, a twentieth for each of ten others</p>
<div class="fl-fluid" aria-hidden="true">${fluidHtml(HALF, f, total)}</div>
${row(plain, "Wire under WFQ: lowest number first")}
${row(held, "Wire under WF²Q: lowest number among packets the fluid link has begun")}
<div class="fl-axis" aria-hidden="true">${axisHtml(total, 5000)}</div>`;
