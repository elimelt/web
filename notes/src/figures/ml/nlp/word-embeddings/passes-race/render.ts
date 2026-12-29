// The race: analogy accuracy of the two word2vec models by passes over the
// text, beside two levels reached by counting. The reader sees one to five
// passes, picks a winner at twenty, and then sees the rest. Data from collect.py.

import data from "../../../../../../content/ml/nlp/word-embeddings-experiments/results.json" with { type: "json" };

const W = 560;
const H = 300;
const TOP = 0.26;
const LAST = 40;
export const ASK = 20;
/** Runs up to this many passes are shown before the reader picks. */
export const SHOWN = 5;
type Run = { passes: number; analogy: number[] };
const level = (vectors: string, power: number | null): number => data.counts.find((c) => c.vectors === vectors && c.power === power)!.analogy[0];
const SHORT = level("ppmi svd", 0.5);
const LONG = level("ppmi", null);
const MODELS: [string, string, Run[]][] = [
  ["skipgram", "skip-gram", data.skipgram],
  ["cbow", "CBOW", data.cbow],
];

const f = (x: number): string => String(Math.round(x * 10) / 10);
export const px = (passes: number): number => 3 + (85 * Math.log(passes)) / Math.log(LAST);
export const py = (share: number): number => 100 * (1 - share / TOP);
const X = (p: number): string => f((px(p) * W) / 100);
const Y = (s: number): string => f((py(s) * H) / 100);
export const percent = (x: number): string => `${(100 * x).toFixed(1)}%`;
const at = (rows: Run[], passes: number): number => rows.find((r) => r.passes === passes)!.analogy[0];

/** The contenders' scores after twenty passes. */
export const FINAL: Record<string, number> = { counts: SHORT, skipgram: at(data.skipgram, ASK), cbow: at(data.cbow, ASK) };
export const NAMES: Record<string, string> = { counts: "the shortened counts", skipgram: "skip-gram", cbow: "CBOW" };
export const WINNER = Object.keys(FINAL).sort((a, b) => FINAL[b] - FINAL[a])[0];

const shown = (rows: Run[], open: boolean): Run[] => rows.filter((r) => open || r.passes <= SHOWN);

export function chart(open: boolean): string {
  const lines = [SHORT, LONG].map((v) => `<path class="pr-level" d="M0 ${Y(v)}H${W}"/>`).join("");
  const curves = MODELS.map(([key, , all]) => {
    const rows = shown(all, open);
    return `<g class="pr-${key}"><path class="pr-curve" d="M${rows.map((r) => `${X(r.passes)} ${Y(r.analogy[0])}`).join("L")}"/>${rows
      .map((r) => `<path class="pr-range" d="M${X(r.passes)} ${Y(r.analogy[1])}V${Y(r.analogy[2])}"/><circle class="pr-run" cx="${X(r.passes)}" cy="${Y(r.analogy[0])}" r="4.2"/>`)
      .join("")}</g>`;
  }).join("");
  const text = (cls: string, passes: number, share: number, t: string) => `<span class="${cls}" style="left:${f(px(passes))}%;top:${f(py(share))}%">${t}</span>`;
  const names = MODELS.map(([key, name, all]) => {
    const last = shown(all, open).at(-1)!;
    return text(`pr-name ${open ? "pr-last" : "pr-end"} pr-${key}`, last.passes, last.analogy[0], name);
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="pr-column" d="M${X(ASK)} 0V${H}"/>${lines}${curves}</svg>${text("pr-name pr-counts", 1, SHORT, "shortened counts, 100 numbers")}${text("pr-name pr-counts", 1, LONG, "full rows of counts")}${names}`;
}

export const alt = (open: boolean): string =>
  MODELS.map(([, name, all]) => `${name}: ${shown(all, open).map((r) => `${percent(r.analogy[0])} after ${r.passes}`).join(", ")}`).join(". ") + `. Counts cut to 100 numbers: ${percent(SHORT)}. Full rows: ${percent(LONG)}.`;

export function verdict(pick: string | null): string {
  const scores = Object.keys(FINAL)
    .sort((a, b) => FINAL[b] - FINAL[a])
    .map((k) => `${NAMES[k]} ${percent(FINAL[k])}`)
    .join(", ");
  const said = pick === null ? "" : pick === WINNER ? "You picked it. " : `You said ${NAMES[pick]}. `;
  return `${said}After 20 passes: ${scores}.`;
}

export function render(): string {
  const ticks = data.skipgram.map((r) => `<span class="pr-x" style="left:${f(px(r.passes))}%">${r.passes}</span>`).join("");
  const picks = Object.keys(FINAL).map((k) => `<button type="button" data-pick="${k}">${NAMES[k]}</button>`).join("");
  return `<p class="pr-title">Analogy questions answered, by passes over the text</p>
<div class="pr-frame"><div class="pr-chart" data-part="chart" role="img" aria-label="${alt(true)}">${chart(true)}</div>${[0, 0.1, 0.2].map((v) => `<span class="pr-y" style="top:${f(py(v))}%">${100 * v}%</span>`).join("")}${ticks}<span class="pr-x pr-unit">passes</span></div>
<p class="pr-ask" data-part="ask" hidden><span>Best after 20 passes?</span> ${picks}</p>
<p class="pr-verdict" data-part="verdict" role="status">${verdict(null)}</p>`;
}
