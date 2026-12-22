// Markup for the TLB reach figure, a static figure built from the measured
// sweep and the page-walk model: the measured ns per load for all three page
// sizes, the split of one of the benchmark's load addresses for each page
// size, and the page-table entries each region size uses. Nothing here runs
// in the browser.

import {
  BASE,
  fmtBytes,
  L1_DTLB_4K,
  loadAddress,
  MEASURED,
  OFFSET_BITS,
  PAGE_LABEL,
  PAGE_SIZES,
  SIZES,
  splitAddress,
  STLB_4K,
  tableFootprint,
  walkRefs,
  WALK_LEVELS,
  type PageSize,
} from "./model";

const f = (x: number): string => x.toFixed(1);
const hex = (x: number): string => "0x" + x.toString(16);

// Chart geometry: ns per load against region size, both log scale. The page
// carries a wide and a narrow copy and CSS shows one, so the text stays
// legible on a phone without a script.
interface Geo {
  W: number;
  H: number;
  M: { left: number; right: number; top: number; bottom: number };
}
const WIDE: Geo = { W: 640, H: 260, M: { left: 50, right: 12, top: 22, bottom: 36 } };
const NARROW: Geo = { W: 400, H: 330, M: { left: 36, right: 10, top: 22, bottom: 36 } };
const Y_LO = 1;
const Y_HI = 400;
const SERIES: Record<PageSize, string> = { "4K": "tr-s4k", "2M": "tr-s2m", "1G": "tr-s1g" };

function xScale(g: Geo, bytes: number): number {
  const lo = Math.log2(SIZES[0]);
  const hi = Math.log2(SIZES[SIZES.length - 1]);
  return g.M.left + 6 + ((Math.log2(bytes) - lo) / (hi - lo)) * (g.W - g.M.left - g.M.right - 12);
}
function yScale(g: Geo, v: number): number {
  const lo = Math.log10(Y_LO);
  const hi = Math.log10(Y_HI);
  const c = Math.log10(Math.min(Y_HI, Math.max(Y_LO, v)));
  return g.M.top + (1 - (c - lo) / (hi - lo)) * (g.H - g.M.top - g.M.bottom);
}

// Region sizes at which a capacity is reached. TLB marks apply to 4 KiB
// pages; data marks use the benchmark's footprint of one 64-byte line per
// 4 KiB of region, against the 48 KiB L1D and 2 MiB L2 of this core.
const MARKS = [
  { bytes: L1_DTLB_4K * 4096, label: "96 × 4 KiB", short: "96", cls: "tr-mark-tlb" },
  { bytes: STLB_4K * 4096, label: "2,048 × 4 KiB", short: "2,048", cls: "tr-mark-tlb" },
  { bytes: 48 * 1024 * 64, label: "lines > L1D", short: "L1D", cls: "tr-mark-data" },
  { bytes: 2 * 1024 * 1024 * 64, label: "lines > L2", short: "L2", cls: "tr-mark-data" },
];

export function chartSvg(narrow = false): string {
  const g = narrow ? NARROW : WIDE;
  const { W, H, M } = g;
  const x = (b: number) => xScale(g, b);
  const y = (v: number) => yScale(g, v);
  const out: string[] = [
    `<svg viewBox="0 0 ${W} ${H}" class="tr-chart ${narrow ? "tr-narrow" : "tr-wide"}" style="aspect-ratio: ${W} / ${H}" role="img" aria-label="Measured nanoseconds per load against region size for 4 KiB, 2 MiB and 1 GiB pages">`,
  ];
  const yTicks = narrow ? [1, 3, 10, 30, 100, 300] : [1, 2, 5, 10, 20, 50, 100, 200];
  for (const v of yTicks) {
    const yy = f(y(v));
    out.push(`<line class="tr-grid" x1="${M.left}" x2="${W - M.right}" y1="${yy}" y2="${yy}"/>`);
    out.push(`<text class="tr-tick" x="${M.left - 6}" y="${f(y(v) + 4)}" text-anchor="end">${v}</text>`);
  }
  const xTicks = narrow ? [2 ** 15, 2 ** 20, 2 ** 25, 2 ** 30] : [2 ** 15, 2 ** 20, 2 ** 25, 2 ** 30, 2 ** 33];
  for (const b of xTicks) {
    const anchor = narrow && b === 2 ** 15 ? "start" : "middle";
    out.push(`<text class="tr-tick" x="${f(x(b))}" y="${H - M.bottom + 16}" text-anchor="${anchor}">${fmtBytes(b).replace(" ", "\u202f")}</text>`);
  }
  out.push(`<text class="tr-axis" x="${M.left + (W - M.left - M.right) / 2}" y="${H - 3}" text-anchor="middle">region size (one load per 4 KiB)</text>`);
  const ym = M.top + (H - M.top - M.bottom) / 2;
  out.push(`<text class="tr-axis" x="11" y="${f(ym)}" text-anchor="middle" transform="rotate(-90 11 ${f(ym)})">ns per load</text>`);
  MARKS.forEach((m, i) => {
    const xx = f(x(m.bytes));
    out.push(`<line class="tr-mark ${m.cls}" x1="${xx}" x2="${xx}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    out.push(`<text class="tr-marklabel ${m.cls}" x="${xx}" y="${M.top - (i % 2 ? 2 : 11)}" text-anchor="middle">${narrow ? m.short : m.label}</text>`);
  });
  for (const page of PAGE_SIZES) {
    const pts = MEASURED.filter((p) => p.page === page).sort((a, b) => a.bytes - b.bytes);
    out.push(`<g class="tr-series ${SERIES[page]}">`);
    for (const p of pts) {
      const xx = f(x(p.bytes));
      out.push(`<line class="tr-range" x1="${xx}" x2="${xx}" y1="${f(y(p.min))}" y2="${f(y(p.max))}"/>`);
    }
    out.push(`<polyline points="${pts.map((p) => `${f(x(p.bytes))},${f(y(p.median))}`).join(" ")}"/>`);
    for (const p of pts) out.push(`<circle cx="${f(x(p.bytes))}" cy="${f(y(p.median))}" r="${narrow ? 2.4 : 2}"/>`);
    out.push(`</g>`);
  }
  out.push(`</svg>`);
  return out.join("");
}

/** The page whose load address the walk rows split: page 1,000 of the region, at the benchmark's hashed line offset. */
export const WALK_PAGE = 1000;

/** One row per page size: the 48 address bits split into the indices its walk reads and the offset. */
export function walkRows(): string {
  const va = loadAddress(WALK_PAGE);
  return PAGE_SIZES.map((page) => {
    const fields = splitAddress(va, page);
    const cells = fields
      .map((fl) => {
        const bits = fl.hi - fl.lo + 1;
        const cls = fl.name === "offset" ? "tr-f-off" : "tr-f-idx";
        const val = fl.name === "offset" ? hex(fl.value) : String(fl.value);
        return `<span class="tr-field ${cls}" style="flex-grow:${bits}"><span class="tr-fname">${fl.name} <small>${fl.hi}:${fl.lo}</small></span><span class="tr-fval">${val}</span></span>`;
      })
      .join("");
    const n = WALK_LEVELS[page];
    return `<div class="tr-walkrow" data-page="${page}"><div class="tr-walklabel"><b>${PAGE_LABEL[page]}</b> <span>${n} entries per miss, up to ${walkRefs(n, 4)} in a VM</span></div><div class="tr-bits">${cells}</div></div>`;
  }).join("");
}

/** Region sizes the footprint table lists, from the sweep. */
export const TABLE_REGIONS: number[] = [2 ** 18, 2 ** 20, 2 ** 23, 2 ** 24, 2 ** 26, 2 ** 28, 2 ** 30, 2 ** 33].map(
  (target) => SIZES.reduce((a, b) => (Math.abs(Math.log2(b / target)) < Math.abs(Math.log2(a / target)) ? b : a)),
);

/** Bytes of page-table entries, over every level, that map a region of `bytes` from BASE. */
export function footprintBytes(bytes: number, page: PageSize): number {
  return tableFootprint(BASE, bytes, page).reduce((s, r) => s + r.bytes, 0);
}

/** The leaf entries one region needs: page-table entries for 4 KiB pages, PD entries for 2 MiB, PDPT entries for 1 GiB. */
export function leafEntries(bytes: number, page: PageSize): number {
  const rows = tableFootprint(BASE, bytes, page);
  return rows[rows.length - 1].entries;
}

export function tableHtml(): string {
  const head = `<tr><th>Region</th>${PAGE_SIZES.map((p) => `<th>${PAGE_LABEL[p]} pages</th>`).join("")}</tr>`;
  const rows = TABLE_REGIONS.map((b) => {
    const cells = PAGE_SIZES.map((p) => {
      const bytes = footprintBytes(b, p);
      const big = bytes > 2 * 2 ** 20 ? ' class="tr-big"' : "";
      return `<td${big}>${fmtBytes(bytes)} <small>${leafEntries(b, p).toLocaleString("en-US")}</small></td>`;
    }).join("");
    return `<tr><td>${fmtBytes(b)}</td>${cells}</tr>`;
  }).join("");
  return `<table class="tr-table"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
}

export function render(_props: Record<string, unknown> = {}): string {
  const va = loadAddress(WALK_PAGE);
  return `<figure class="tr" aria-label="Measured TLB reach, the page walk for each page size, and the page-table footprint">
<p class="tr-label">Measured ns per load against region size (log scales); bars are the range over five runs</p>
<div class="tr-plot">${chartSvg(false)}${chartSvg(true)}</div>
<p class="tr-key"><span><i class="tr-key-4k"></i>4 KiB pages</span><span><i class="tr-key-2m"></i>2 MiB pages</span><span><i class="tr-key-1g"></i>1 GiB pages (to 2 GiB)</span></p>
<div class="tr-walkbox">
<p class="tr-label">The same load address, <code>${hex(va)}</code>, split for each page size; the walk reads one entry per index, and the offset widens from ${OFFSET_BITS["4K"]} to ${OFFSET_BITS["2M"]} to ${OFFSET_BITS["1G"]} bits</p>
${walkRows()}
<p class="tr-label">Page-table entries that map the whole region, in bytes over all levels, with the number of leaf entries in small type; shaded where they exceed the 2 MiB L2</p>
${tableHtml()}
</div>
<figcaption>The chart replays tlb_sweep.c on a 4-vCPU KVM guest (Emerald Rapids): a random cyclic pointer chase with one load per 4 KiB of the region, each region backed by 4 KiB pages, 2 MiB transparent huge pages or 1 GiB hugetlbfs pages. TLB marks use 96 L1 DTLB and 2,048 second-level entries for 4 KiB pages. The address rows split the load in page ${WALK_PAGE.toLocaleString("en-US")} of a region at ${hex(BASE)}, the benchmark's layout; the table counts the entries with the x86-64 four-level layout from the same base.</figcaption>
</figure>`;
}
