import { count, esc } from "#lib/format.ts";
import { BINS, DATA, place, type Near, type Query } from "./model.ts";

export const START = { query: 0, k: 0 };
/** One scale of heights for all sections and all k. The lower drawing has 0.56 of the height of the upper one. */
const TALLEST = Math.max(...DATA.queries.flatMap((q) => q.before));
export const LOWER = 0.56;

export function bars(counts: number[], up: boolean): string {
  const y = (c: number) => ((up ? 1 - c / TALLEST : c / TALLEST / LOWER) * 100).toFixed(2);
  let d = `M0 ${up ? 100 : 0}`;
  counts.forEach((c, i) => (d += `V${y(c)}H${i + 1}`));
  return `${d}V${up ? 100 : 0}Z`;
}

export const title = ([note, heading]: string[]): string => `${note}, ${heading ? `“${heading}”` : "the opening"}`;

export const ordinal = (n: number): string => {
  const end = n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${count(n)}${end}`;
};

export const rows = (q: Query, k: number): string =>
  q.near
    .map(
      (n: Near, i) =>
        `<tr${i ? "" : ` class="sv-first"`}><td>${ordinal(i + 1)}<small>${n.before.toFixed(3)}</small></td><td>${esc(title(n.name))}</td><td><b>${ordinal(n.rank[k])}</b><small>${n.after[k].toFixed(3)}</small></td></tr>`,
    )
    .join("");

export interface View {
  before: string;
  after: string;
  /** Upper and lower ends of the five lines, in a drawing 680 wide. */
  lines: [number, number][];
}

export const view = (q: Query, k: number): View => ({
  before: bars(q.before, true),
  after: bars(q.after[k], false),
  lines: q.near.map((n) => [place(n.before) * 6.8, place(n.after[k]) * 6.8]),
});

export function render(): string {
  const q = DATA.queries[START.query];
  const k = DATA.ks[START.k];
  const v = view(q, START.k);
  const options = DATA.queries.map((o, i) => `<option value="${i}"${i === START.query ? " selected" : ""}>${esc(title(o.name))}</option>`).join("");
  const ticks = [1, 1.2, 1.6, 1.8].map((x) => `<span style="left:${place(x)}%">${x.toFixed(1)}</span>`).join("");
  const right = place(Math.SQRT2);
  const lines = v.lines.map(([a, b], i) => `<line data-part="line${i}"${i ? "" : ` class="sv-first"`} stroke="currentColor" x1="${a}" y1="0" x2="${b}" y2="72"/>`).reverse().join("");
  const plot = (part: string, d: string) => `<div class="sv-plot sv-${part}"><svg viewBox="0 0 ${BINS} 100" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" fill-opacity="0.4" data-part="${part}" d="${d}"/></svg>`;
  return `<div class="sv-controls"><label>Section <select name="query" disabled>${options}</select></label>
<label>Numbers kept <input type="range" name="k" min="0" max="${DATA.ks.length - 1}" step="1" value="${START.k}" aria-valuetext="${k} numbers" disabled> <output name="kept">${count(k)}</output></label></div>
<div class="sv-stage" role="img" aria-label="Two histograms of the distances to all other sections, with lines that join the places of the five nearest">
${plot("before", v.before)}<span class="sv-name">With all ${count(DATA.words)} words</span></div>
<div class="sv-lines"><svg viewBox="0 0 680 72" preserveAspectRatio="none" aria-hidden="true">${lines}</svg></div>
${plot("after", v.after)}<span class="sv-name">With <output name="kept2">${count(k)}</output> numbers</span></div>
<i class="sv-right" style="left:${right}%"></i><span class="sv-name sv-angle" style="left:${right}%">right angle</span>
<div class="sv-ticks" aria-hidden="true"><span class="sv-axis">distance</span>${ticks}<span style="left:${right}%">√2</span></div>
</div>
<table><thead><tr><th>Before</th><th>The five nearest sections, with their distances</th><th>After</th></tr></thead><tbody data-part="rows">${rows(q, START.k)}</tbody></table>`;
}
