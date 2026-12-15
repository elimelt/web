// Markup for the Spectre variant 1 replay. Three parts: the timing
// histograms of cached and flushed probe loads with leak.c's threshold; the
// secret and the string recovered by majority vote after R rounds (the secret's
// characters pick a byte); and a 16 x 16 grid of the 256 probe lines for the
// picked byte, shaded by how many of the first R rounds read each line as
// cached. The build renders the preset with the controls disabled; client.ts
// redraws the same parts.

import { esc, num } from "../../shared/format";
import { bins, correct, counts, MODE_LABEL, MODES, OVERFLOW, recover, run, split, vote, type Mode } from "./model";

export interface Props {
  /** plain | lfence | mask: which victim's recorded run to replay. */
  mode?: unknown;
  /** Secret byte shown in the grid, 0 to 39. */
  byte?: unknown;
  /** Rounds counted, 1 to 100. */
  rounds?: unknown;
  caption?: unknown;
}

export interface State {
  mode: Mode;
  k: number;
  R: number;
}

const clampInt = (v: unknown, lo: number, hi: number, dflt: number): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && v !== undefined && v !== null && v !== "" ? Math.max(lo, Math.min(hi, n)) : dflt;
};

export function stateFrom(props: Props): State {
  const mode = MODES.includes(props.mode as Mode) ? (props.mode as Mode) : "plain";
  const r = run(mode);
  return { mode, k: clampInt(props.byte, 0, r.secret.length - 1, 4), R: clampInt(props.rounds, 1, r.rounds, 3) };
}

const hex = (v: number): string => `0x${v.toString(16).padStart(2, "0")}`;
const printable = (v: number): boolean => v >= 33 && v <= 126;
/** A byte as a short label: 0x4d “M”, 0x20 (space), 0x00. */
export function byteLabel(v: number | null): string {
  if (v === null) return "none";
  if (v === 32) return `${hex(v)} (space)`;
  return printable(v) ? `${hex(v)} “${String.fromCharCode(v)}”` : hex(v);
}
const glyph = (v: number | null): string => (v === null ? "?" : v === 32 ? "␣" : printable(v) ? String.fromCharCode(v) : "·");
const pct = (a: number, b: number, d = 1): string => `${num((100 * a) / b, d)}%`;

// timing histograms --------------------------------------------------------

const HW = 640, HH = 196, HL = 44, HR = 12, HT = 14, HB = 40;
const BIN = 10;

export function histHtml(s: State): string {
  const r = run(s.mode);
  const hb = bins(r.hit, BIN), mb = bins(r.miss, BIN);
  const nHit = r.hit.reduce((a, b) => a + b, 0), nMiss = r.miss.reduce((a, b) => a + b, 0);
  const share = (b: { count: number }, n: number) => b.count / n;
  const top = Math.max(...hb.map((b) => share(b, nHit)), ...mb.map((b) => share(b, nMiss)));
  const ymax = Math.ceil(top * 10) / 10;
  // cycles 0..OVERFLOW on the axis, then a gap and one wider bar for the overflow bucket
  const gap = 12, ow = 22;
  const plotW = HW - HL - HR - gap - ow;
  const x = (c: number) => HL + (plotW * c) / OVERFLOW;
  const y = (f: number) => HT + (HH - HT - HB) * (1 - f / ymax);
  const g: string[] = [];
  for (let f = 0; f <= ymax + 1e-9; f += ymax > 0.4 ? 0.2 : 0.1) {
    g.push(`<line class="spx-grid" x1="${HL}" x2="${HW - HR}" y1="${y(f).toFixed(1)}" y2="${y(f).toFixed(1)}"/><text class="spx-axis" x="${HL - 6}" y="${(y(f) + 4).toFixed(1)}" text-anchor="end">${Math.round(f * 100)}%</text>`);
  }
  for (let c = 0; c < OVERFLOW; c += 50) g.push(`<text class="spx-axis" x="${x(c).toFixed(1)}" y="${HH - HB + 16}" text-anchor="middle">${c}</text>`);
  const ox = HW - HR - ow;
  g.push(`<text class="spx-axis" x="${(ox + ow / 2).toFixed(1)}" y="${HH - HB + 16}" text-anchor="middle">≥${OVERFLOW}</text>`);
  g.push(`<text class="spx-axis" x="${((HL + HW - HR) / 2).toFixed(1)}" y="${HH - 3}" text-anchor="middle">probe load latency (cycles, ${BIN}-cycle bins)</text>`);
  const bar = (b: { lo: number; hi: number; count: number }, n: number, cls: string, label: string) => {
    if (!b.count) return "";
    const over = b.hi === Infinity;
    const x0 = over ? ox : x(b.lo), x1 = over ? ox + ow : x(b.hi);
    const range = over ? `${OVERFLOW} cycles or more` : `${b.lo} to ${b.hi - 1} cycles`;
    return `<rect class="spx-bar ${cls}" x="${x0.toFixed(1)}" y="${y(share(b, n)).toFixed(1)}" width="${Math.max(0.8, x1 - x0 - 0.6).toFixed(1)}" height="${(y(0) - y(share(b, n))).toFixed(1)}"><title>${esc(`${label}, ${range}: ${b.count.toLocaleString("en-US")} of ${n.toLocaleString("en-US")} loads (${pct(b.count, n)})`)}</title></rect>`;
  };
  hb.forEach((b) => g.push(bar(b, nHit, "spx-hit", "cached line")));
  mb.forEach((b) => g.push(bar(b, nMiss, "spx-miss", "flushed line")));
  g.push(`<line class="spx-axisline" x1="${HL}" x2="${HW - HR}" y1="${y(0)}" y2="${y(0)}"/>`);
  const tx = x(r.threshold);
  g.push(`<line class="spx-thresh" x1="${tx.toFixed(1)}" x2="${tx.toFixed(1)}" y1="${HT - 6}" y2="${y(0)}"/><text class="spx-threshlabel" x="${(tx + 5).toFixed(1)}" y="${HT + 6}">threshold ${r.threshold} cycles</text>`);
  return `<svg class="spx-hist" viewBox="0 0 ${HW} ${HH}" role="img" aria-label="${esc(`Latency of cached and flushed probe loads, threshold ${r.threshold} cycles`)}">${g.join("")}</svg>`;
}

export function histStats(s: State): string {
  const r = run(s.mode);
  const h = split(r.hit, r.threshold), m = split(r.miss, r.threshold);
  return `Cached line: median ${r.hitMedian} cycles, ${pct(h.cached, h.total)} at or under the threshold. Flushed line: median ${r.missMedian} cycles, ${pct(m.total - m.cached, m.total)} over it. Threshold: midpoint of the medians, ${r.threshold} cycles (${h.total.toLocaleString("en-US")} loads each).`;
}

// secret and recovered string ---------------------------------------------

export function stringsHtml(s: State): string {
  const r = run(s.mode);
  const guesses = recover(r, s.R);
  const cell = (k: number, row: "secret" | "got") => {
    const truth = r.secret.charCodeAt(k), g = guesses[k];
    const ok = g === truth;
    const v = row === "secret" ? truth : g;
    const cls = ["spx-ch", row === "got" ? (ok ? "spx-ok" : "spx-bad") : "", k === s.k ? "spx-sel" : ""].filter(Boolean).join(" ");
    const title = row === "secret" ? `byte ${k}: ${byteLabel(truth)}` : `byte ${k}: guess ${byteLabel(g)}, ${ok ? "correct" : "wrong"}`;
    return `<button type="button" class="${cls}" data-k="${k}" aria-pressed="${k === s.k}" title="${esc(title)}" aria-label="${esc(title)}" disabled>${esc(glyph(v))}</button>`;
  };
  const n = r.secret.length;
  const idx = (row: "secret" | "got") => Array.from({ length: n }, (_, k) => cell(k, row)).join("");
  return `<div class="spx-row"><span class="spx-rowlabel">Secret</span><span class="spx-chars">${idx("secret")}</span></div>
<div class="spx-row"><span class="spx-rowlabel">Recovered</span><span class="spx-chars">${idx("got")}</span></div>`;
}

export function scoreText(s: State): string {
  const r = run(s.mode);
  const c = correct(r, s.R);
  return `${c} of ${r.secret.length} bytes correct after ${s.R} ${s.R === 1 ? "round" : "rounds"}`;
}

// probe-line grid ------------------------------------------------------------

const C = 17, G0 = 22;

export function gridHtml(s: State): string {
  const r = run(s.mode);
  const c = counts(r, s.k, s.R);
  const truth = r.secret.charCodeAt(s.k);
  const g = vote(c).value;
  const W = G0 + 16 * C + 2;
  const parts: string[] = [];
  for (let i = 0; i < 16; i++) {
    parts.push(`<text class="spx-axis" x="${G0 + i * C + C / 2}" y="${G0 - 7}" text-anchor="middle">${i.toString(16)}</text>`);
    parts.push(`<text class="spx-axis" x="${G0 - 5}" y="${G0 + i * C + C / 2 + 4}" text-anchor="end">${i.toString(16)}</text>`);
  }
  for (let v = 0; v < 256; v++) {
    const cx = G0 + (v & 15) * C, cy = G0 + (v >> 4) * C;
    const f = c[v] / s.R;
    const fill = c[v] ? ` style="fill-opacity:${(0.18 + 0.82 * f).toFixed(3)}"` : "";
    const t = `line ${byteLabel(v)}: cached in ${c[v]} of ${s.R} ${s.R === 1 ? "round" : "rounds"}`;
    parts.push(`<rect class="spx-cell${c[v] ? " spx-on" : ""}" x="${cx + 0.5}" y="${cy + 0.5}" width="${C - 1}" height="${C - 1}"${fill}><title>${esc(t)}</title></rect>`);
  }
  const mark = (v: number, cls: string) => `<rect class="spx-mark ${cls}" x="${G0 + (v & 15) * C - 1}" y="${G0 + (v >> 4) * C - 1}" width="${C + 2}" height="${C + 2}"/>`;
  parts.push(mark(truth, "spx-mark-true"));
  if (g !== null && g !== truth) parts.push(mark(g, "spx-mark-guess"));
  return `<svg class="spx-grid16" viewBox="0 0 ${W} ${W}" role="img" aria-label="${esc(`Probe lines for byte ${s.k}, shaded by rounds read as cached`)}">${parts.join("")}</svg>`;
}

export function infoHtml(s: State): string {
  const r = run(s.mode);
  const c = counts(r, s.k, s.R);
  const truth = r.secret.charCodeAt(s.k);
  const g = vote(c);
  const lit = c.filter((x) => x > 0).length;
  const rounds = `${s.R} ${s.R === 1 ? "round" : "rounds"}`;
  const ok = g.value === truth;
  const verdict = g.value === null ? "No line read as cached: no guess." : ok ? "Correct." : "Wrong.";
  const tie = g.tied > 1 ? ` ${g.tied} lines tie; the lowest value wins.` : "";
  return `<dl class="spx-dl">
<dt>Byte</dt><dd>${s.k} (positions 0 to ${r.secret.length - 1})</dd>
<dt>True value</dt><dd>${esc(byteLabel(truth))}, cached in ${c[truth]} of ${rounds}</dd>
<dt>Majority guess</dt><dd>${esc(byteLabel(g.value))}${g.value === null ? "" : `, cached in ${g.count} of ${rounds}`}</dd>
<dt>Lines ever cached</dt><dd>${lit} of 256</dd>
</dl><p class="spx-verdict" data-tone="${ok ? "ok" : "bad"}">${esc(verdict + tie)}</p>`;
}

// the figure -----------------------------------------------------------------

export function render(props: Props): string {
  const s = stateFrom(props);
  const r = run(s.mode);
  const caption = typeof props.caption === "string" ? props.caption : "Each round of leak.c flushes the 256 probe lines, makes 30 calls to the victim (5 of them out of bounds, pointing at the secret byte), then times one load from each probe line. leak.c does not record the round's training value.";
  const modes = MODES.map((m) => `<button type="button" name="mode-${m}" class="spx-mode" aria-pressed="${m === s.mode}" aria-controls="spx-body" disabled>${esc(MODE_LABEL[m])}</button>`).join("");
  return `<figure class="spx" data-state="${esc(JSON.stringify(s))}">
<div class="spx-controls">
<div class="spx-modes" role="group" aria-label="Victim">${modes}</div>
<label class="spx-slider"><span>Rounds counted <output name="rounds">${s.R}</output></span><input type="range" name="rounds" min="1" max="${r.rounds}" step="1" value="${s.R}" aria-controls="spx-body" disabled></label>
</div>
<p class="spx-note spx-src">Replay of recorded runs (run 1 of each victim) on Linux 6.18, Intel Xeon 2.1 GHz in a Firecracker VM, kernel spectre_v1 mitigations: usercopy/swapgs barriers.</p>
<div class="spx-body" id="spx-body">
<div class="spx-panel">
<div class="spx-head">Probe load timing</div>
<div class="spx-legend"><span><i class="spx-key spx-key-hit"></i>cached line</span><span><i class="spx-key spx-key-miss"></i>flushed line</span><span><i class="spx-key spx-key-thresh"></i>threshold: at or under reads as cached</span></div>
<div data-part="hist">${histHtml(s)}</div>
<p class="spx-note" data-part="histstats">${esc(histStats(s))}</p>
</div>
<div class="spx-panel">
<div class="spx-head">Recovered string <span class="spx-score" data-part="score">${esc(scoreText(s))}</span></div>
<div class="spx-strings" data-part="strings">${stringsHtml(s)}</div>
<p class="spx-note">Pick a character of the secret to see its probe lines. ␣ is a space, · a byte that is not printable.</p>
</div>
<div class="spx-panel">
<div class="spx-head">Probe lines for one byte</div>
<div class="spx-gridwrap">
<div class="spx-gridbox"><div data-part="grid">${gridHtml(s)}</div>
<div class="spx-legend"><span><i class="spx-key spx-key-scale"></i>rounds cached, 0 to all</span><span><i class="spx-key spx-key-true"></i>true byte</span><span><i class="spx-key spx-key-guess"></i>wrong guess</span></div></div>
<div class="spx-info" data-part="info">${infoHtml(s)}</div>
</div>
<p class="spx-note">Row is the high hex digit of the line, column the low digit.</p>
</div>
</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
