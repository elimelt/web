// The lengths of the two lists during one scan, true and as the kernel has them, for a refresh at a chosen point.
// Under it: how much of the hot file was left after the scan, for each point, worked out (line) and recorded (dots, sentence).

import { play, share, type Look, type Setup } from "../scan-board/model.ts";
import ends from "./ends.json" with { type: "json" };

export const RUN: Setup = { hot: 48, limit: 128, scan: 320, step: 4 };
export const STEP = 8;
/** -8 stands for a refresh before the first read. */
export const RANGE = { min: -8, max: 160 };
export const FIRST = 0;
const recorded = ends as Record<string, number[]>;

const W = 480;
const X0 = 40;
const X1 = 476;
const Y0 = 196;
const Y1 = 26;
const S0 = Y0 + 62;
const S1 = S0 + 56;
const H = S1 + 42;
export const x = (mb: number) => X0 + ((X1 - X0) * (mb + 16)) / (RUN.scan + 16);
const y = (mb: number) => Y0 - ((Y0 - Y1) * mb) / 128;
const n = (v: number) => (Math.round(v * 10) / 10).toString();
const line = (looks: Look[], f: (l: Look) => number) => looks.map((l) => `${n(x(l.at))},${n(y(f(l)))}`).join(" ");

const run = (at: number) => play([0, 0], at < 0 ? [] : [at], RUN);
const cache = new Map<number, number>();
export function left(at: number): number {
  if (!cache.has(at)) cache.set(at, share(run(at).looks.at(-1)!.cached));
  return cache.get(at)!;
}
export const points = Array.from({ length: (RANGE.max - RANGE.min) / STEP + 1 }, (_, i) => RANGE.min + i * STEP);

export function drawing(at: number): string {
  const { looks } = run(at);
  const from = Math.max(at, 0);
  const b = looks.find((l) => l.at >= from)!.believed;
  const strips = at >= 0 && b.inactive < b.active;
  const full = looks.find((l) => l.active + l.inactive > 125)!.at;
  const band = strips ? `<rect class="ol-strip" x="${n(x(Math.max(from, full)))}" y="${Y1}" width="${n(X1 - x(Math.max(from, full)))}" height="${Y0 - Y1}"/><text class="ol-n-strip" x="${X1 - 4}" y="${n(y(25))}" text-anchor="end">pages leave the active list</text>` : "";
  const flat = at < 0 ? "" : `<line class="ol-on ol-old" x1="${n(x(at))}" x2="${X1}" y1="${n(y(b.active))}" y2="${n(y(b.active))}"/><line class="ol-off ol-old" x1="${n(x(at))}" x2="${X1}" y1="${n(y(b.inactive))}" y2="${n(y(b.inactive))}"/>`;
  const grid = [0, 64, 128].map((v) => `<line class="ol-grid" x1="${X0}" x2="${X1}" y1="${n(y(v))}" y2="${n(y(v))}"/><text x="${X0 - 5}" y="${n(y(v) + 4)}" text-anchor="end">${v}</text>`).join("");
  const mark = at < 0 ? "" : `<line class="ol-mark" x1="${n(x(at))}" x2="${n(x(at))}" y1="${Y1}" y2="${Y0}"/><line class="ol-mark" x1="${n(x(at))}" x2="${n(x(at))}" y1="${S0}" y2="${S1}"/>`;
  const end = looks.at(-1)!;
  const gap = Math.abs(y(end.active) - y(end.inactive));
  const names = `<text class="ol-n-off" x="${X1}" y="${n(y(end.inactive) - 6)}" text-anchor="end">inactive list</text><text class="ol-n-on" x="${X1}" y="${n(y(end.active) + (gap < 30 ? 16 : -6))}" text-anchor="end">active list</text>`;
  const s = (v: number) => S1 - (S1 - S0) * v;
  const dots = points
    .map((p) => (recorded[p] ?? []).map((v) => `<circle class="ol-dot" cx="${n(x(p))}" cy="${n(s(v))}" r="${p === at ? 4.6 : 3}"/>`)[0] ?? "")
    .join("");
  const curve = `<polyline class="ol-curve" points="${points.map((p) => `${n(x(p))},${n(s(left(p)))}`).join(" ")}"/>`;
  return `<text x="0" y="12">MB on each list</text>${band}${grid}
<polyline class="ol-on" points="${line(looks, (l) => l.active)}"/><polyline class="ol-off" points="${line(looks, (l) => l.inactive)}"/>${flat}${names}${mark}
${[0, 64, 128, 192, 256, 320].map((m) => `<text x="${n(x(m))}" y="${Y0 + 16}" text-anchor="${m === 320 ? "end" : "middle"}">${m}${m === 320 ? " MB" : ""}</text>`).join("")}
<text x="0" y="${S0 - 14}">hot file left after the scan, by the moment of the refresh</text>
<line class="ol-grid" x1="${X0}" x2="${X1}" y1="${S0}" y2="${S0}"/><line class="ol-grid" x1="${X0}" x2="${X1}" y1="${S1}" y2="${S1}"/><text x="${X0 - 5}" y="${S0 + 4}" text-anchor="end">all</text><text x="${X0 - 5}" y="${S1 + 4}" text-anchor="end">none</text>${curve}${dots}`;
}

/** What was recorded, the middle one of three runs. */
const kept = (at: number) => [...recorded[at]].sort((a, b) => a - b)[1];
const pct = (v: number) => (v > 0.995 ? "all of it" : v < 0.005 ? "none of it" : `${Math.round(100 * v)}%`);
export function say(at: number): string {
  if (at < 0) return `<b>Refreshed before the reads.</b> The kernel takes both lists for empty, leaves the active one alone, and ${pct(kept(at))} stays.`;
  const b = run(at).looks.find((l) => l.at >= at)!.believed;
  const m = (v: number) => `${Math.round(v)} MB`;
  const rule = b.inactive < b.active ? "The inactive list looks short, so pages leave the active list for as long as the numbers stand" : "The inactive list looks long enough, so the active list is left alone";
  return `<b>Refreshed after ${at} MB of the scan:</b> ${m(b.active)} active, ${m(b.inactive)} inactive. ${rule}. Left at the end: ${pct(kept(at))}.`;
}
export const label = (at: number) => `Lengths of the active and the inactive list during a scan of 320 MB. ${say(at).replace(/<[^>]+>/g, "")}`;
export const value = (at: number) => (at < 0 ? "before the reads" : `after ${at} MB of the scan`);

export function render(): string {
  return `<svg viewBox="0 0 ${W} ${H - 30}" data-part="drawing" role="img" aria-label="${label(FIRST)}">${drawing(FIRST)}</svg>
<div class="ol-slide"><input type="range" name="at" min="${RANGE.min}" max="${RANGE.max}" step="${STEP}" value="${FIRST}" aria-label="When the counters are refreshed" aria-valuetext="${value(FIRST)}" disabled></div>
<p class="ol-say" data-part="say" aria-live="polite">${say(FIRST)}</p>
<p class="ol-key"><span><i class="ol-k-true"></i>true length</span><span><i class="ol-k-old"></i>length the kernel goes by</span><span><i class="ol-k-dot"></i>recorded on Linux 6.18</span></p>`;
}
