// Mispredictions against table size, one small plot per program on the same
// axes. Drawn once, at build time, from the lab's results.json.
import { count } from "#lib/format.ts";

export interface Results {
  programs: Record<string, { static_branches: number }>;
  configs: { predictor: string; entries: number; bits: number; programs: Record<string, { mpki: number[] }> }[];
}

export const ORDER = ["python", "cc1", "grep", "xz", "gzip", "bzip2", "sort"];
const W = 200;
const H = 134;
const L = 24;
const B = 20;
const TOP = 32;
const X = (bytes: number) => L + ((Math.log2(bytes) - 4) / (Math.log2(32768) - 4)) * (W - L - 4);
const Y = (mpki: number) => H - B - (mpki / TOP) * (H - B - 6);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function series(r: Results, program: string, predictor: string): { bytes: number; mpki: number }[] {
  return r.configs
    .filter((c) => c.predictor === predictor)
    .map((c) => ({ bytes: c.bits / 8, mpki: mean(c.programs[program].mpki) }))
    .sort((a, b) => a.bytes - b.bytes);
}

const n1 = (x: number) => Number(x.toFixed(1));

function plot(r: Results, program: string): string {
  const line = (p: string, cls: string) => `<path class="${cls}" d="M${series(r, program, p).map((s) => `${n1(X(s.bytes))} ${n1(Y(s.mpki))}`).join("L")}"/>`;
  const tage = series(r, program, "tage")[0];
  const grid = [0, 10, 20, 30].map((v) => `<path class="ms-grid" d="M${L} ${Y(v)}H${W - 4}"/><text x="${L - 4}" y="${Y(v) + 4}" class="ms-y">${v}</text>`).join("");
  const ticks = [[16, "16 B"], [1024, "1 KB"], [32768, "32 KB"]] as [number, string][];
  const axis = ticks.map(([v, t], i) => `<path class="ms-grid" d="M${X(v)} ${H - B}v3"/><text x="${X(v)}" y="${H - 4}" class="ms-x${i === 2 ? " ms-end" : i === 0 ? " ms-start" : ""}">${t}</text>`).join("");
  const at = (p: string) => series(r, program, p).map((s) => `${s.mpki.toFixed(1)}`);
  return `<div class="ms-one"><p><b>${program}</b> ${count(r.programs[program].static_branches)} branches</p><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${program}: counters fall from ${at("bimodal")[0]} to ${at("bimodal").at(-1)} misses per 1000 instructions, gshare from ${at("gshare")[0]} to ${at("gshare").at(-1)}, TAGE ${tage.mpki.toFixed(1)}">${grid}${axis}${line("bimodal", "ms-counters")}${line("tournament", "ms-both")}${line("gshare", "ms-gshare")}<circle class="ms-tage" cx="${n1(X(tage.bytes))}" cy="${n1(Y(tage.mpki))}" r="3.6"/></svg></div>`;
}

export const render = (r: Results): string => `<div class="ms-grid-of">${ORDER.map((p) => plot(r, p)).join("")}
<ul class="ms-key"><li><svg viewBox="0 0 26 10"><path class="ms-counters" d="M1 5H25"/></svg> 2-bit counters</li><li><svg viewBox="0 0 26 10"><path class="ms-gshare" d="M1 5H25"/></svg> gshare</li><li><svg viewBox="0 0 26 10"><path class="ms-both" d="M1 5H25"/></svg> both, and a chooser</li><li><svg viewBox="0 0 26 10"><circle class="ms-tage" cx="13" cy="5" r="3.6"/></svg> TAGE</li></ul></div>
<p class="ms-axes">Up: mispredictions per 1000 instructions. Across: storage, doubling. “Branches” counts the different branch instructions that ran.</p>`;
