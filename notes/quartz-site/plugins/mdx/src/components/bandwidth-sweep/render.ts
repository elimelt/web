// Markup for the bandwidth sweep figure, drawn whole at build time from the
// recorded medians. With one kernel it overlays the four thread counts, each
// with the capacity of its team's private caches, and tabulates each count's
// plateaus and L2 cliff. With several kernels it draws them at one thread
// count, adds the write-allocate total of each kernel with normal stores as a
// dashed line, and tabulates the DRAM rates for every thread count.

import { esc } from "../../shared/format";
import {
  allocates,
  busFactor,
  byThreads,
  capacities,
  DRAM_MIN,
  GiB,
  KiB,
  L1,
  L2,
  L3,
  LATENCY_NS,
  LEVELS,
  LINE,
  l2Cliff,
  MiB,
  plateau,
  preset,
  series,
  THREADS,
  type Kernel,
  type Preset,
} from "./model";

export interface Props {
  kernels?: unknown;
  threads?: unknown;
}

export const W = 640;
export const H = 290;
const M = { left: 50, right: 12, top: 30, bottom: 38 };
const X_LO = 14; // log2(16 KiB)
const X_HI = 32; // log2(4 GiB)
const f = (x: number): string => x.toFixed(1);
export const gbs = (x: number): string => (x >= 1000 ? x.toFixed(0) : x.toFixed(1));

export const xPos = (bytes: number): number => M.left + ((Math.log2(bytes) - X_LO) / (X_HI - X_LO)) * (W - M.left - M.right);

export function sizeLabel(bytes: number): string {
  if (bytes >= GiB) return `${+(bytes / GiB).toFixed(2)} GiB`;
  if (bytes >= MiB) return `${+(bytes / MiB).toFixed(2)} MiB`;
  return `${+(bytes / KiB).toFixed(2)} KiB`;
}

const KERNEL_LABEL: Record<Kernel, string> = {
  read: "read",
  copy: "copy",
  triad: "triad",
  "copy-nt": "copy, streaming stores",
  "triad-nt": "triad, streaming stores",
};

/** One drawn line: a kernel at a thread count, optionally scaled to bus bytes. */
export interface Line {
  cls: string;
  k: Kernel;
  t: number;
  scale: number;
  dashed: boolean;
  label: string;
}

export function lines(p: Preset): Line[] {
  if (byThreads(p)) {
    const k = p.kernels[0];
    return THREADS.map((t) => ({ cls: `bw-t${t}`, k, t, scale: 1, dashed: false, label: `${t} thread${t > 1 ? "s" : ""}` }));
  }
  const t = p.threads;
  return p.kernels.flatMap((k) => {
    const base: Line = { cls: `bw-k-${k}`, k, t, scale: 1, dashed: false, label: KERNEL_LABEL[k] };
    if (!allocates(k)) return [base];
    return [base, { ...base, scale: busFactor(k), dashed: true, label: `${KERNEL_LABEL[k]} with write-allocate reads` }];
  });
}

/** The y range covers every drawn point and its range. */
export function yRange(ls: Line[]): [number, number] {
  const vals = ls.flatMap((ln) => series(ln.k, ln.t).flatMap((pt) => [pt[2] * ln.scale, pt[3] * ln.scale]));
  return [Math.min(...vals) * 0.85, Math.max(...vals) * 1.12];
}

const Y_TICKS = [5, 10, 20, 50, 100, 200, 500, 1000, 2000];
const X_TICKS = [16 * KiB, 256 * KiB, 4 * MiB, 64 * MiB, 1 * GiB, 4 * GiB];

export function chartSvg(p: Preset): string {
  const ls = lines(p);
  const [lo, hi] = yRange(ls);
  const plotH = H - M.top - M.bottom;
  const y = (v: number) => M.top + (1 - (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * plotH;
  const what = byThreads(p) ? `${p.kernels[0]} with 1 to 4 threads` : `${ls.map((l) => l.label).join(", ")}, ${p.threads} thread${p.threads > 1 ? "s" : ""}`;
  const out: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="bw-chart" role="img" aria-label="${esc(`Measured bandwidth in GB/s against working-set size: ${what}`)}">`];
  for (const v of Y_TICKS) {
    if (v < lo || v > hi) continue;
    const yy = f(y(v));
    out.push(`<line class="bw-grid" x1="${M.left}" x2="${W - M.right}" y1="${yy}" y2="${yy}"/>`);
    // On a phone the 2x labels, and one sitting on the x axis labels, are
    // dropped so the rest do not overlap.
    const minor = String(v)[0] === "2" || y(v) > M.top + plotH - 12 ? " bw-minor" : "";
    out.push(`<text class="bw-tick${minor}" x="${M.left - 6}" y="${f(y(v) + 4)}" text-anchor="end">${v}</text>`);
  }
  for (const b of X_TICKS) {
    // On a phone only 16 KiB, 4 MiB and 4 GiB keep their labels.
    const minor = b === 256 * KiB || b === 64 * MiB || b === GiB ? " bw-minor" : "";
    out.push(`<text class="bw-tick${minor}" x="${f(xPos(b))}" y="${H - M.bottom + 17}" text-anchor="middle">${sizeLabel(b)}</text>`);
  }
  out.push(`<text class="bw-axis" x="${M.left + (W - M.left - M.right) / 2}" y="${H - 3}" text-anchor="middle">working set (all arrays together)</text>`);
  const ym = M.top + plotH / 2;
  out.push(`<text class="bw-axis" x="12" y="${f(ym)}" text-anchor="middle" transform="rotate(-90 12 ${f(ym)})">GB/s</text>`);

  // DRAM-resident sizes, and the shared L3.
  const xd = xPos(DRAM_MIN);
  out.push(`<rect class="bw-dram" x="${f(xd)}" y="${M.top}" width="${f(W - M.right - xd)}" height="${plotH}"/>`);
  out.push(`<text class="bw-note" x="${f((xd + W - M.right) / 2)}" y="${M.top - 8}" text-anchor="middle">DRAM</text>`);
  const x3 = f(xPos(L3));
  out.push(`<line class="bw-cap" x1="${x3}" x2="${x3}" y1="${M.top}" y2="${H - M.bottom}"/>`);
  out.push(`<text class="bw-note" x="${x3}" y="${M.top - 8}" text-anchor="middle">L3</text>`);

  if (byThreads(p)) {
    // Each team's private capacity: a tick in its series color at t x L1 and t x L2.
    for (const [lv, one] of [["L1", L1], ["L2", L2]] as const) {
      out.push(`<text class="bw-note" x="${f(xPos(one * 2))}" y="${M.top - 8}" text-anchor="middle">t × ${lv}</text>`);
      for (const t of THREADS) {
        const xx = f(xPos(t * one));
        out.push(`<line class="bw-tcap bw-t${t}" x1="${xx}" x2="${xx}" y1="${M.top - 3}" y2="${M.top + 9}"/>`);
      }
    }
  } else {
    for (const c of capacities(p.threads).filter((c) => c.level !== "L3")) {
      const xx = f(xPos(c.bytes));
      out.push(`<line class="bw-cap" x1="${xx}" x2="${xx}" y1="${M.top}" y2="${H - M.bottom}"/>`);
      out.push(`<text class="bw-note" x="${xx}" y="${M.top - 8}" text-anchor="middle">${p.threads > 1 ? `${p.threads}×` : ""}${c.level}</text>`);
    }
  }

  for (const ln of ls) {
    const pts = series(ln.k, ln.t);
    out.push(`<g class="bw-series ${ln.cls}${ln.dashed ? " bw-dashed" : ""}">`);
    if (!byThreads(p) && !ln.dashed) {
      for (const pt of pts) {
        out.push(`<line class="bw-range" x1="${f(xPos(pt[0]))}" x2="${f(xPos(pt[0]))}" y1="${f(y(pt[2]))}" y2="${f(y(pt[3]))}"/>`);
      }
    }
    out.push(`<polyline points="${pts.map((pt) => `${f(xPos(pt[0]))},${f(y(pt[1] * ln.scale))}`).join(" ")}"/>`);
    out.push(`</g>`);
  }
  out.push(`</svg>`);
  return out.join("");
}

const cell = (v: string) => `<td>${v}</td>`;

/** One kernel: per thread count, the L2 cliff, the plateau in each level and Little's law per core. */
export function threadsTable(k: Kernel): string {
  const head = `<tr><th scope="col">Threads</th><th scope="col">L2 cliff</th>${LEVELS.map((lv) => `<th scope="col">${lv}</th>`).join("")}<th scope="col">Lines in flight per core</th></tr>`;
  const body = THREADS.map((t) => {
    const c = l2Cliff(k, t);
    const perCore = plateau(k, t, "DRAM") / t;
    const inflight = (perCore * LATENCY_NS) / LINE;
    return (
      `<tr><th scope="row"><i class="bw-key bw-t${t}"></i>${t}</th>` +
      cell(`${sizeLabel(c.from)} to ${sizeLabel(c.to)}`) +
      LEVELS.map((lv) => cell(gbs(plateau(k, t, lv)))).join("") +
      cell(`≥ ${inflight.toFixed(0)}`) +
      `</tr>`
    );
  }).join("");
  return `<table class="bw-table"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

/** Several kernels: their DRAM plateau at every thread count, with the write-allocate total where it applies. */
export function kernelsTable(ks: Kernel[]): string {
  const cols = ks.flatMap((k) => (allocates(k) ? [{ k, bus: false }, { k, bus: true }] : [{ k, bus: false }]));
  const head = `<tr><th scope="col">Threads</th>${cols
    .map(({ k, bus }) => `<th scope="col"><i class="bw-key bw-k-${k}${bus ? " bw-key-dashed" : ""}"></i>${esc(KERNEL_LABEL[k])}${bus ? ` × ${busFactor(k) === 1.5 ? "3/2" : "4/3"}` : ""}</th>`)
    .join("")}</tr>`;
  const body = THREADS.map((t) => `<tr><th scope="row">${t}</th>${cols.map(({ k, bus }) => cell(gbs(plateau(k, t, "DRAM", bus)))).join("")}</tr>`).join("");
  return `<table class="bw-table"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

function keys(p: Preset): string {
  const ls = lines(p).map((ln) => `<span><i class="bw-key ${ln.cls}${ln.dashed ? " bw-key-dashed" : ""}"></i>${esc(ln.label)}</span>`);
  const cap = byThreads(p) ? `<span><i class="bw-key-tick"></i>t × L1, t × L2: the team's private caches</span>` : `<span><i class="bw-key bw-key-cap"></i>cache capacity</span>`;
  return ls.join("") + cap;
}

export function render(props: Props = {}): string {
  const p = preset(props);
  const table = byThreads(p)
    ? `<p class="bw-label">Median GB/s inside each level, where the L2 cliff falls, and lines in flight per core in DRAM by Little's law (${LATENCY_NS.toFixed(1)} ns, ${LINE} B lines)</p>${threadsTable(p.kernels[0])}`
    : `<p class="bw-label">DRAM bandwidth in GB/s, median over 1 to 4 GiB, at each thread count</p>${kernelsTable(p.kernels)}`;
  const what = byThreads(p)
    ? `${p.kernels[0]} (sum of one array) with 1 to 4 threads`
    : `${p.kernels.join(" and ")} with ${p.threads} thread${p.threads > 1 ? "s" : ""}, each point with its range over 5 runs` +
      p.kernels
        .filter(allocates)
        .map((k) => `; the dashed ${esc(k)} line multiplies it by ${busFactor(k) === 1.5 ? "3/2" : "4/3"} to count the read of each destination line that a normal store makes first (write-allocate)`)
        .join("");
  return `<figure class="bw">
<p class="bw-keys">${keys(p)}</p>
<div class="bw-plot">${chartSvg(p)}</div>
${table}
<figcaption>Measured, not simulated: ${what}, in a 4-vCPU KVM guest on an Emerald Rapids Xeon (48 KiB L1D and 2 MiB L2 per core, 260 MiB shared L3). Bandwidth counts bytes as STREAM does, one read or write per array element.</figcaption>
</figure>`;
}
