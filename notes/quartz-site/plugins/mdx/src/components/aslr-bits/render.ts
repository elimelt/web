// Markup for the ASLR bits figure: one row per memory region with its 48
// address bits (bit 47 on the left) shaded by how random each bit was over
// 20,000 runs, the randomization in bits, and, once a region is "leaked", what
// that leak reveals about the others. A calculator line turns the bits left
// for one target into guessing odds. The build renders the whole figure with
// the controls disabled; the client redraws the same parts.

import { esc, num } from "../../shared/format";
import { DATA } from "./data";
import { BITS, KEYS, afterLeak, alignLabel, entropy, groups, odds, pair, regions, type Bin, type Key, type Knowledge, type RegionStats } from "./model";

export interface Props {
  /** pie (default) or nopie */
  binary?: string;
  /** region key to show as leaked: text, brk, stack, argv, mmap, libc, vdso, malloc */
  leak?: string;
  /** region key for the guessing odds; default libc */
  target?: string;
  caption?: string;
}

export interface State {
  bin: Bin;
  leak: number | null;
  target: number;
}

const keyIndex = (k: unknown): number => KEYS.indexOf(String(k) as Key);

export function stateFrom(props: Props): State {
  const bin: Bin = props.binary === "nopie" ? "nopie" : "pie";
  const leak = keyIndex(props.leak);
  const target = keyIndex(props.target);
  return { bin, leak: leak >= 0 ? leak : null, target: target >= 0 ? target : KEYS.indexOf("libc") };
}

const hex12 = (v: number) => `0x${v.toString(16).padStart(12, "0")}`;
const count = (v: number) => Math.round(v).toLocaleString("en-US");
const bitsText = (b: number) => `${num(b, 1)} bit${num(b, 1) === "1.0" ? "" : "s"}`;

function statusText(k: Knowledge, leakName: string): string {
  switch (k.status) {
    case "leaked": return "leaked";
    case "exact": return `follows from the ${leakName} address`;
    case "partial": return `${bitsText(k.bits)} left`;
    case "independent": return "unchanged by the leak";
    case "fixed": return "known without a leak";
  }
}

/** One cell per bit, bit 47 first. Constant bits show their value; random bits are shaded by entropy. */
export function cellsHtml(r: RegionStats): string {
  const out: string[] = [];
  for (let b = BITS - 1; b >= 0; b--) {
    const p = r.p1[b];
    const nib = b !== BITS - 1 && b % 4 === 3 ? " asb-nib" : "";
    if (p === 0 || p === 1) out.push(`<span class="asb-b asb-k${p}${nib}">${p}</span>`);
    else out.push(`<span class="asb-b asb-r${nib}" style="--h:${entropy(p).toFixed(3)}" title="bit ${b}: P(1) = ${p.toFixed(4)}"></span>`);
  }
  return out.join("");
}

export function rowsHtml(s: State, disabled = false): string {
  const rs = regions(s.bin);
  const know = afterLeak(s.bin, s.leak);
  const leakName = s.leak === null ? "" : rs[s.leak].name;
  return rs
    .map((r, i) => {
      const k = know[i];
      const status = s.leak === null && k.status !== "fixed" ? "" : statusText(k, leakName);
      const read = r.positions === 1 ? "0 bits, fixed" : `${bitsText(r.bits)}, ${alignLabel(r.align)}`;
      return `<button type="button" class="asb-row" name="leak-${r.key}" data-status="${s.leak === null && k.status !== "fixed" ? "none" : k.status}" aria-pressed="${s.leak === i}"${disabled ? " disabled" : ""}>
<span class="asb-name"><b>${esc(r.name)}</b><code>${hex12(r.example)}</code></span>
<span class="asb-cells">${cellsHtml(r)}</span>
<span class="asb-read"><b>${esc(read)}</b><small>${esc(status)}</small></span>
</button>`;
    })
    .join("");
}

/** Bit positions over the cell columns. */
export function axisHtml(): string {
  const marks = new Map([[47, "47"], [40, "40"], [32, "32"], [21, "21"], [12, "12"], [0, "0"]]);
  const cells: string[] = [];
  for (let b = BITS - 1; b >= 0; b--) cells.push(`<span>${marks.get(b) ?? ""}</span>`);
  return `<div class="asb-axis" aria-hidden="true"><span class="asb-name"></span><span class="asb-cells">${cells.join("")}</span><span class="asb-read"></span></div>`;
}

/** Which regions move together in every run of this binary. */
export function linksHtml(s: State): string {
  const rs = regions(s.bin);
  const parts = groups(s.bin).map((g) => g.map((i) => rs[i].name).join(" and "));
  const near: string[] = [];
  for (let i = 0; i < rs.length; i++) {
    for (let j = i + 1; j < rs.length; j++) {
      const d = pair(s.bin, i, j).distinct;
      if (d > 1 && d <= 4) near.push(`${rs[i].name} and ${rs[j].name} differ by one of ${d} values`);
    }
  }
  return `Same offset in all ${DATA[s.bin].n.toLocaleString("en-US")} runs: ${parts.join("; ")}.${near.length ? ` ${near.join("; ")}.` : ""}`;
}

export function oddsHtml(s: State): string {
  const rs = regions(s.bin);
  const t = rs[s.target];
  const k = afterLeak(s.bin, s.leak)[s.target];
  const given = s.leak !== null && s.leak !== s.target ? ` given the leaked ${esc(rs[s.leak].name)} address` : "";
  if (k.positions === 1) {
    const why = k.status === "leaked" ? "it is the leaked address" : k.status === "exact" ? "it is a constant offset from the leaked address" : "it is the same in every run";
    return `<b>${esc(t.name)}</b>: 0 bits${given}; ${why}, so no guessing is needed.`;
  }
  const o = odds(k.positions);
  return `<b>${esc(t.name)}</b>: ${bitsText(k.bits)} unknown${given}, ${count(k.positions)} possible places. One blind guess succeeds with probability 2<sup>${num(-k.bits, 1)}</sup> (1 in ${count(o.fresh)}). A forking server's children keep the parent's layout, so brute force needs ${count(o.forking)} tries on average (about 2<sup>${num(k.bits - 1, 1)}</sup>); if every try meets a freshly executed process, ${count(o.fresh)}.`;
}

const segs = (s: State) =>
  (["pie", "nopie"] as Bin[])
    .map((b) => `<button type="button" name="bin-${b}" class="asb-seg" aria-pressed="${s.bin === b}" disabled>${b === "pie" ? "PIE" : "non-PIE"}</button>`)
    .join("");

export function render(props: Props): string {
  const s = stateFrom(props);
  const rs = regions(s.bin);
  const options = rs.map((r, i) => `<option value="${r.key}"${i === s.target ? " selected" : ""}>${esc(r.name)}</option>`).join("");
  const caption =
    props.caption ??
    "Addresses printed by one small C program in 20,000 executions per binary on Linux 6.18 (x86_64, randomize_va_space = 2). Bits of randomization = log2 of the number of places a region was seen to start, from its observed range and alignment. printf in libc is 2 MiB aligned because ld.so maps libc with one 2,174,352-byte reservation and ext4 aligns file mappings of 2 MiB or more to 2 MiB (thp_get_unmapped_area).";
  return `<figure class="asb" data-state="${esc(JSON.stringify(s))}">
<div class="asb-controls"><span class="asb-segs" role="group" aria-label="Binary">${segs(s)}</span><span class="asb-hint">Click a region to leak its address.</span><button type="button" name="clear" class="asb-clear" disabled>Clear leak</button></div>
<div class="asb-grid">${axisHtml()}<div class="asb-rows" data-part="rows">${rowsHtml(s, true)}</div></div>
<div class="asb-legend"><span><i class="asb-b asb-k0">0</i><i class="asb-b asb-k1">1</i>same in every run</span><span><i class="asb-b asb-r" style="--h:1"></i><i class="asb-b asb-r" style="--h:0.5"></i>random bit, shaded by entropy</span><span><i class="asb-key asb-key-exact"></i>follows from the leak</span><span><i class="asb-key asb-key-partial"></i>fewer bits left</span></div>
<p class="asb-links" data-part="links">${esc(linksHtml(s))}</p>
<div class="asb-calc"><label>Target <select name="target" disabled>${options}</select></label><output name="odds">${oddsHtml(s)}</output></div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
