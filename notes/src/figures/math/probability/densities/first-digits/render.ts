// Two sets of numbers on a logarithmic axis, over stripes where a number begins
// with 1, and beside each the share of every first digit. Multiplying all numbers
// by a factor slides the shape along and leaves it as it is.

export const STEPS = 24; // factors 10^(k/24)
const BINS = 12; // bars per decade
const DECADES = 9;
const LG2 = Math.log10(2);
export const benford = (digit: number): number => Math.log10(1 + 1 / digit);

export interface Numbers {
  n: number;
  /** First bar, in twelfths of a decade above 1. */
  from: number;
  hist: number[];
  /** For each factor, the share of the first digits 1 to 9. */
  shares: number[][];
}
export type Data = Record<"sizes" | "words", Numbers>;
/** Height of the drawing in shares per decade. */
export const SETS = [
  { key: "sizes", name: "Sizes of", what: "files, in bytes", top: 0.9 },
  { key: "words", name: "Lengths of", what: "notes on this site, in words", top: 4.2 },
] as const;

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const percent = (v: number): string => `${Math.round(v * 100)}%`;

/** The histogram after k steps, split into what lies on a stripe and what doesn't. */
export function shape(set: Numbers, k: number, top: number): { one: string; rest: string; area: number } {
  let [one, rest, area] = ["", "", 0];
  const slab = (a: number, b: number, h: number) => (b > a && a < DECADES ? `M${(100 * a).toFixed(1)} 100V${(100 - (100 * h) / top).toFixed(1)}H${(100 * Math.min(b, DECADES)).toFixed(1)}V100Z` : "");
  set.hist.forEach((count, i) => {
    if (!count) return;
    const a = (set.from + i) / BINS + k / STEPS;
    const b = a + 1 / BINS;
    const h = (count / set.n) * BINS;
    // The stripes run from each power of ten to twice that.
    for (let ten = Math.floor(a + 1e-9); ten < b - 1e-9; ten++) {
      const [s, m, e] = [Math.max(a, ten), Math.min(b, Math.max(a, ten + LG2)), Math.min(b, ten + 1)];
      one += slab(s, m, h);
      rest += slab(Math.max(s, m), e, h);
      if (m > s) area += (m - s) * h;
    }
  });
  return { one, rest, area };
}

const bars = (shares: number[]): string =>
  shares.map((s, i) => `<span class="${i ? "" : "fd-first"}"><i style="height:${(s * 115).toFixed(1)}%"></i><u style="bottom:${(benford(i + 1) * 115).toFixed(1)}%"></u></span>`).join("");

export interface View {
  factor: string;
  parts: Record<string, { one: string; rest: string; bars: string; say: string }>;
}
export function view(data: Data, k: number): View {
  const parts: View["parts"] = {};
  for (const { key, top } of SETS) {
    const shares = data[key].shares[k % STEPS];
    const { one, rest } = shape(data[key], k, top);
    parts[key] = { one, rest, bars: bars(shares), say: DIGITS.map((d) => `${d}: ${percent(shares[d - 1])}`).join(", ") };
  }
  const factor = 10 ** (k / STEPS);
  return { factor: factor >= 9.995 ? "10" : factor.toFixed(2), parts };
}

const NAMES = ["1", "", "100", "", "10K", "", "1M", "", "100M"];

export function render(data: Data): string {
  const v = view(data, 0);
  const stripes = Array.from({ length: DECADES }, (_, i) => `M${100 * i} 0h${(100 * LG2).toFixed(1)}V100h${(-100 * LG2).toFixed(1)}Z`).join("");
  const set = ({ key, name, what, top }: (typeof SETS)[number]) => {
    const p = v.parts[key];
    return `<div class="fd-set"><div><p>${name} ${data[key].n.toLocaleString("en-US")} ${what}</p>
<div class="fd-plot" style="height:${(top * 2.8).toFixed(2)}rem" aria-hidden="true"><svg viewBox="0 0 ${100 * DECADES} 100" preserveAspectRatio="none"><path class="fd-stripes" d="${stripes}"/><path class="fd-rest" data-part="${key}rest" d="${p.rest}"/><path class="fd-one" data-part="${key}one" d="${p.one}"/></svg></div>
<div class="fd-axis" aria-hidden="true">${NAMES.map((t) => `<span>${t}</span>`).join("")}</div></div>
<div><p>First digit</p><div class="fd-bars" role="img" data-part="${key}bars" aria-label="${p.say}">${p.bars}</div><div class="fd-digits" aria-hidden="true">${DIGITS.map((d) => `<span>${d}</span>`).join("")}</div></div></div>`;
  };
  return `<label class="fd-factor"><span>Every number times <output data-part="factor">${v.factor}</output></span><input type="range" name="step" min="0" max="${STEPS}" step="1" value="0" aria-label="Multiply every number" disabled></label>
${SETS.map(set).join("")}
<p class="fd-note"><span>Blue</span> numbers begin with 1, and the stripes are where such numbers lie. The marks across the bars are Benford’s law.</p>`;
}
