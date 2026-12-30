// The bar of GPU-hours, used twice: once for Llama 3.1 405B, once for the
// reader's own run.

import { EXAMPLE, estimate, llama, type Bill, type Estimate, type Run } from "./model.ts";

const PARTS: { key: keyof Bill; cls: string; words: string }[] = [
  { key: "arithmetic", cls: "th-sum", words: "the arithmetic, at data-sheet speed" },
  { key: "inside", cls: "th-in", words: "lost inside training steps" },
  { key: "around", cls: "th-out", words: "lost to saves, crashes and repeated work" },
];

const three = (x: number): string => x.toLocaleString("en-US", { maximumSignificantDigits: 3 });

/** GPU-hours given in millions, in the unit that reads best. */
export function hoursText(m: number): string {
  if (m >= 1) return `${m < 100 ? m.toFixed(1) : three(m)} million`;
  return three(m * 1e6);
}

export function barHtml(b: Bill, fmt: (x: number) => string): string {
  const total = b.arithmetic + b.inside + b.around;
  const pct = (x: number) => ((100 * x) / total).toFixed(2);
  const bar = PARTS.map((p) => `<i class="${p.cls}" style="width:${pct(b[p.key])}%"></i>`).join("");
  const rows = PARTS.map((p) => `<li><i class="${p.cls}"></i><b>${fmt(b[p.key])}</b> <span>${p.words}</span></li>`).join("");
  return `<div class="th-bar" aria-hidden="true">${bar}</div><ul class="th-rows">${rows}</ul>`;
}

export function renderLlama(): string {
  // Whole millions: the parts are not known better than that.
  return `${barHtml(llama(), (x) => x.toFixed(0))}<p class="th-note">Millions of H100-hours for Llama 3.1 405B. The total is published; the three parts are an estimate.</p>`;
}

export function answerHtml(e: Estimate | null): string {
  if (!e) return `<p class="th-days">Enter a number in every field. MFU and goodput run from 1 to 100.</p>`;
  const days = e.days >= 1 ? `${three(e.days)} days` : `${three(e.days * 24)} hours`;
  return `<p class="th-days"><b>${days}</b>, ${hoursText(e.hours)} GPU-hours, ${three(e.rate)} tokens a second while it trains</p>${barHtml(e, hoursText)}`;
}

const box = (key: keyof Run, name: string, value: number, step: string): string =>
  `<input type="number" name="${key}" aria-label="${name}" value="${value}" min="0" step="${step}" inputmode="decimal" disabled>`;

export function renderEstimate(run: Run = EXAMPLE): string {
  return `<p class="th-form">${[
    `<label>${box("params", "billions of parameters", run.params, "any")} billion parameters</label>`,
    `<label>${box("tokens", "trillions of tokens", run.tokens, "any")} trillion tokens</label>`,
    `<label>${box("gpus", "number of H100s", run.gpus, "1")} H100s</label>`,
    `<label>${box("mfu", "MFU in per cent", run.mfu, "any")} % MFU</label>`,
    `<label>${box("goodput", "goodput in per cent", run.goodput, "any")} % goodput</label>`,
  ].join("")}</p><div data-part="answer" aria-live="polite">${answerHtml(estimate(run))}</div>`;
}
