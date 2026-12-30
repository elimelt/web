// Running totals: each translation's score after every token, as a line that
// can only fall. scores.json is written by opening.py from the model itself.

import cases from "./scores.json" with { type: "json" };

interface Text {
  text?: string;
  pieces: string[];
  logp: number[];
  place?: number[];
}
export interface Line {
  /** short, english or "" for the ordinary one: the colours of the dots. */
  kind: string;
  label: string;
  logp: number[];
  /** Where the label stands from the line's last point. */
  at?: "right" | "under";
  /** A remark on the line, after so many tokens. */
  note?: [number, string];
}

export const [pilot, billboards] = cases as unknown as (Record<string, Text> & { source: string; reference_logp: number })[];
export const sum = (l: number[]): number => l.reduce((a, b) => a + b, 0);
export const minus = (x: number, d = 1): string => (x < 0 ? "−" : "") + Math.abs(x).toFixed(d);

/** The beginning of a text, with the word at which it leaves the other one marked. */
function start(label: string, kind: string, lang: string, text: string, fork: string): string {
  const words = text.split(" ").slice(0, 9).map((w) => (w === fork ? `<b>${w}</b>` : w));
  return `<p class="sc-start" data-kind="${kind}"><small>${label}</small> <span lang="${lang}">${words.join(" ")} …</span></p>`;
}

/** Lines over the number of tokens, drawn as steps' ends joined; labels are HTML so that they keep their size. */
export function chart(lines: Line[], high: number, low: number, wide: number, step: number, aria: string): string {
  const x = (n: number) => ((100 * n) / wide).toFixed(2);
  const y = (v: number) => ((100 * (high - v)) / (high - low)).toFixed(2);
  const grid = [];
  for (let v = high; v >= low; v -= step) grid.push(v);
  const drawn = lines.map((l) => {
    let total = 0;
    const points = [[0, 0], ...l.logp.map((p, i) => [i + 1, (total += p)])];
    return { ...l, total, n: l.logp.length, points };
  });
  return `<div class="sc-plot" role="img" aria-label="${aria}">
${grid.map((v) => `<span class="sc-grid" style="top:${y(v)}%"><small>${minus(v, 0)}</small></span>`).join("")}
<svg viewBox="0 0 100 100" preserveAspectRatio="none">${drawn.map((l) => `<polyline data-kind="${l.kind}" points="${l.points.map(([n, v]) => `${x(n)},${y(v)}`).join(" ")}"/>`).join("")}</svg>
${drawn.map((l) => `<span class="sc-end" data-at="${l.at ?? "right"}" data-kind="${l.kind}" style="left:${x(l.n)}%;top:${y(l.total)}%"><b>${minus(l.total)}</b> ${l.label}</span>`).join("")}
${drawn.map((l) => (l.note ? `<span class="sc-note" style="left:${x(l.note[0])}%;top:${y(l.points[l.note[0]][1])}%">${l.note[1]}</span>` : "")).join("")}</div>
<p class="sc-foot" aria-hidden="true"><span>0</span><span>tokens written</span><span>${wide}</span></p>`;
}

const OPTIONS = [
  { value: "full", label: "all of it", kind: "" },
  { value: "cut", label: "cut short", kind: "short", at: "under" },
  { value: "blank", label: "blank", kind: "blank" },
] as const;

export function threeHtml(): string {
  const rows = OPTIONS.map((o) => {
    const t = pilot[o.value] as Text;
    return `<label><input type="radio" name="sc-guess" value="${o.value}" disabled><span class="sc-line" lang="de">${t.text || "<i>(blank)</i>"}</span><b class="sc-answer">${minus(sum(t.logp))}</b></label>`;
  }).join("");
  const lines = OPTIONS.map((o) => ({ kind: o.kind, label: o.label, at: "at" in o ? o.at : undefined, logp: (pilot[o.value] as Text).logp }));
  return `<fieldset><legend>Which does the model think most likely?</legend>${rows}</fieldset>
<div class="sc-after"><p class="sc-title">Total score as each token is added</p>${chart(lines, 0, -14, 40, 2, "Three falling lines. Blank ends at −10.7 after one token, cut short at −10.5 after 14, all of it at −12.6 after 25.")}</div>`;
}

export function copyHtml(): string {
  const lines = [
    { kind: "", label: "German", logp: billboards.full.logp },
    { kind: "english", label: "English copy", logp: billboards.copy.logp, note: [6, "<i>has</i> instead of <i>hat</i>"] as [number, string] },
  ];
  const texts = start("German", "", "de", billboards.full.text!, "hat") + start("English copy", "english", "en", billboards.copy.text!, "has");
  return `${texts}<p class="sc-title">Total score as each token is added</p>${chart(lines, 0, -16, 70, 4, "Two falling lines. The English copy drops five points at has, stays nearly level after it and ends at −11.8, above the German translation at −13.5.")}`;
}
