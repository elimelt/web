// Memory drawn as the two lists, the next page to go at the bottom, for each point of the scan.

import { SETUP, play, share, type Board } from "./model.ts";
import { recorded } from "./recorded.ts";

export const SLOT = 16; // MB between places for a read
export const SLOTS = SETUP.scan / SLOT;
export const MAX = 3;
export const FIRST = [0, 64];

const W = 480;
export const X0 = 40;
export const X1 = 476;
const TOP = 22;
const LISTS = 268; // px for the whole limit
const Y0 = TOP + LISTS;
const STRIP = 34;
const S0 = Y0 + 46; // top of the strip
const H = S0 + STRIP + 40;
const STEP = 4;
export const x = (mb: number) => X0 + ((X1 - X0) * mb) / SETUP.scan;
const y = (mb: number) => Y0 - (LISTS * mb) / 126;
const n = (v: number) => (Math.round(v * 10) / 10).toString();

function lists(b: Board): string {
  const d = { hot: "", scan: "", safe: "" };
  const w = x(STEP) - x(0);
  let edge = "";
  let full = "";
  b.looks.forEach((l, i) => {
    if (i === b.looks.length - 1) return;
    let at = 0;
    for (const r of l.order) {
      const box = `M${n(x(l.at))} ${n(y(at))}h${n(w)}V${n(y(at + r.mb))}h${n(-w)}z`;
      d[r.active ? "safe" : r.hot ? "hot" : "scan"] += box;
      at += r.mb;
    }
    if (l.active > 0) edge += `M${n(x(l.at))} ${n(y(l.inactive))}h${n(w)}`;
    full += `${full ? "L" : "M"}${n(x(l.at))} ${n(y(at))}h${n(w)}`;
  });
  return `<path class="rb-scan" d="${d.scan}"/><path class="rb-hot" d="${d.hot}"/><path class="rb-safe" d="${d.safe}"/><path class="rb-edge" d="${edge}"/><path class="rb-full" d="${full}"/>`;
}

/** The names go where there is room for them. */
function names(b: Board): string {
  const spot = (want: (r: { hot: boolean; active: boolean }) => boolean, text: string, cls: string) => {
    let best = { mb: 0, at: 0, y: 0 };
    for (const l of b.looks) {
      if (l.at < 20 || l.at > 200) continue;
      let at = 0;
      for (const r of l.order) {
        if (want(r) && r.mb > best.mb + 0.5) best = { mb: r.mb, at: l.at, y: at + r.mb / 2 };
        at += r.mb;
      }
    }
    if (best.mb < 9) return "";
    return `<text class="rb-name ${cls}" x="${n(Math.min(x(best.at) + 6, X1 - 150))}" y="${n(y(best.y) + 4)}">${text}</text>`;
  };
  return spot((r) => r.active, "hot file, active list", "rb-on") + spot((r) => !r.hot, "scanned pages", "rb-in-scan");
}

/** What the kernel recorded, as an area, and what the model says, as a line. */
export function strip(reads: number[], which: "lists" | "gens", b: Board | null, top: number): string {
  const rec = recorded(which, reads);
  const yy = (v: number) => n(top + STRIP * (1 - v));
  let area = `M${X0} ${top + STRIP}`;
  rec.forEach((v, i) => (area += `L${n(x(i * SETUP.step))} ${yy(v)}`));
  area += `L${X1} ${top + STRIP}z`;
  const line = b ? `<polyline class="rb-model" points="${b.looks.filter((l) => l.at % SETUP.step === 0).map((l) => `${n(x(l.at))},${yy(share(l.cached))}`).join(" ")}"/>` : "";
  return `<path class="rb-rec" d="${area}"/>${line}<path class="rb-axis" d="M${X0} ${top}V${top + STRIP}H${X1}"/><text x="${X0 - 5}" y="${top + 9}" text-anchor="end">all</text><text x="${X0 - 5}" y="${top + STRIP}" text-anchor="end">none</text>`;
}

export const ticks = (top: number) =>
  [0, 64, 128, 192, 256].map((m) => `<text x="${n(x(m))}" y="${top}" text-anchor="${m === 256 ? "end" : "middle"}">${m}${m === 256 ? " MB" : ""}</text>`).join("");

export function drawing(reads: number[]): string {
  const b = play(reads, "always", { ...SETUP, step: STEP });
  const marks = [...new Set(reads)].map((r) => `<line class="rb-read" x1="${n(x(r))}" x2="${n(x(r))}" y1="${TOP - 6}" y2="${Y0}"/>`).join("");
  return `<text x="0" y="11">evicted last</text><text x="${X1}" y="11" text-anchor="end">room for file pages, 126 MB</text><line class="rb-axis" x1="${X0}" x2="${X1}" y1="${TOP}" y2="${TOP}"/>
${lists(b)}${marks}${names(b)}<path class="rb-out" d="M${X0 - 14} ${Y0 - 34}v28m-4 -6l4 6l4 -6"/><text x="0" y="${Y0 + 14}">evicted next</text>
<text x="0" y="${S0 - 9}">hot file in memory</text>${strip(reads, "lists", b, S0)}${ticks(S0 + STRIP + 16)}<text x="${X1}" y="${S0 + STRIP + 32}" text-anchor="end">scanned so far</text>`;
}

const pct = (v: number) => (v > 0.995 ? "all" : v < 0.005 ? "none" : `${Math.round(100 * v)}%`);
export function verdict(reads: number[]): string {
  const rec = recorded("lists", reads);
  const end = rec.at(-1)!;
  // A read either finds everything or fetches the whole file again.
  const later = play(reads).missed.slice(1);
  const whole = later.filter((mb) => mb >= SETUP.hot).length;
  const who = later.length === 1 ? "The second read" : whole === 0 ? "The second and third read" : whole === 2 ? "The second and third read each" : later[0] >= SETUP.hot ? "The second read" : "The third read";
  const disk = later.length === 0 ? "" : whole === 0 ? ` ${who} found it all in memory.` : ` ${who} fetched the whole file from the disk again.`;
  return `<b>${end > 0.995 ? "All of the hot file" : end < 0.005 ? "None of the hot file" : `${pct(end)} of the hot file`}</b> is in memory at the end.${disk}`;
}
export function label(reads: number[]): string {
  const at = reads.map((r) => `${r}`).join(", ");
  return `Contents of memory during a scan of 256 MB, with the hot file read at ${at} MB. ${verdict(reads).replace(/<[^>]+>/g, "")}`;
}

/** The row of places for a read. The first is always taken; pressing it again reads twice at the start. */
export function slots(reads: number[]): string {
  return Array.from({ length: SLOTS }, (_, i) => {
    const at = i * SLOT;
    const k = reads.filter((r) => r === at).length;
    const on = i === 0 ? k > 1 : k > 0;
    return `<button type="button" data-at="${at}" aria-pressed="${on}" class="${k ? "rb-has" : ""}" aria-label="${i === 0 ? "Read twice before the scan" : `Read at ${at} MB`}" disabled><span>${i === 0 && k > 1 ? "2×" : k ? "1×" : ""}</span></button>`;
  }).join("");
}

export function render(): string {
  return `<div class="rb-slots" data-part="slots" role="group" aria-label="When the hot file is read">${slots(FIRST)}</div>
<svg viewBox="0 0 ${W} ${H}" data-part="drawing" role="img" aria-label="${label(FIRST)}">${drawing(FIRST)}</svg>
<p class="rb-key"><span><i class="rb-k-hot"></i>hot file, inactive</span><span><i class="rb-k-safe"></i>hot file, active</span><span><i class="rb-k-rec"></i>recorded on Linux 7.4</span><span><i class="rb-k-model"></i>computed by the model</span></p>
<p class="rb-verdict" data-part="verdict" aria-live="polite">${verdict(FIRST)}</p>`;
}

/** Text of a Try: "0,16,80". */
export const parse = (state: string): number[] =>
  state
    .split(",")
    .map(Number)
    .filter((v) => v >= 0 && v < SETUP.scan && v % SLOT === 0)
    .sort((a, b) => a - b)
    .slice(0, MAX);

/** Presses the place at `at`: adds a read, or takes it away. With three reads placed, the one placed last moves. */
export function press(placed: number[], at: number): number[] {
  const extra = [...placed];
  const i = extra.indexOf(at);
  if (i >= 0) extra.splice(i, 1);
  else {
    if (extra.length >= MAX - 1) extra.pop();
    extra.push(at);
  }
  return extra;
}
