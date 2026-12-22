// Markup for the chunked prefill figure: the long prompt's token bar, which the
// reader cuts, above the iterations of the replay and the gaps between output
// tokens. The build renders it with no cuts; the client redraws the same SVG
// after every cut. Two layouts are drawn and CSS shows one.

import { esc, num } from "../../shared/format";
import { chunks, LONG, SLICE, simulate, summarize, type Result, type Summary } from "./model";

export interface Geometry {
  w: number;
  left: number;
  right: number;
  bar: number;
  iterTop: number;
  tokH: number;
  gapTop: number;
  gapH: number;
  h: number;
}

const base = { bar: 34, iterTop: 116, tokH: 86, gapTop: 280, gapH: 92, h: 404 };
export const LAYOUTS: Record<"wide" | "narrow", Geometry> = {
  wide: { w: 640, left: 64, right: 14, ...base },
  narrow: { w: 360, left: 46, right: 10, ...base },
};

export const PROMPT = SLICE[LONG].prompt;
/** Cuts snap to the KV-cache block size, 16 tokens. */
export const SNAP = 16;
const GAP_MAX = 0.55;
export const T0 = 2.45;

export const windowEnd = (res: Result): number => Math.max(3.4, Math.ceil((res.first[LONG] + 0.3) * 10) / 10);

export const tokX = (g: Geometry, tok: number): number => g.left + (tok / PROMPT) * (g.w - g.left - g.right);
export const xTok = (g: Geometry, x: number): number => {
  const raw = ((x - g.left) / (g.w - g.left - g.right)) * PROMPT;
  return Math.max(SNAP, Math.min(PROMPT - 1, Math.round(raw / SNAP) * SNAP));
};

export interface View {
  cuts: number[];
  cursor: number;
  focus: boolean;
}

export const initialView = (): View => ({ cuts: [], cursor: 2048, focus: false });

const fmtTok = (n: number): string => (n >= 1000 ? `${Math.floor(n / 1000)},${String(n % 1000).padStart(3, "0")}` : String(n));

function bar(g: Geometry, v: View, disabled: boolean): string {
  const out: string[] = [];
  const y = g.bar;
  const parts = chunks(v.cuts);
  const label = `Request ${LONG + 1}'s prompt, ${fmtTok(PROMPT)} tokens, in ${parts.length} chunk${parts.length > 1 ? "s" : ""}: ${parts.join(", ")}. Arrow keys move the cursor, Enter adds or removes a cut at token ${v.cursor}.`;
  out.push(
    `<text class="cp-head" x="${g.left}" y="${y - 16}">Request ${LONG + 1}'s prompt, ${fmtTok(PROMPT)} tokens${g.w > 500 ? " (click to cut)" : ""}</text>`,
    `<g class="cp-bar" ${disabled ? "" : 'tabindex="0" '}role="slider" aria-valuemin="${SNAP}" aria-valuemax="${PROMPT - 1}" aria-valuenow="${v.cursor}" aria-label="${esc(label)}">`,
    `<rect class="cp-hit" x="${g.left - 4}" y="${y - 4}" width="${g.w - g.left - g.right + 8}" height="34"/>`,
  );
  let at = 0;
  parts.forEach((c, i) => {
    const x0 = tokX(g, at);
    const x1 = tokX(g, at + c);
    out.push(`<rect class="cp-chunk${i % 2 ? " cp-alt" : ""}" x="${x0}" y="${y}" width="${x1 - x0}" height="26"/>`);
    const text = fmtTok(c);
    if (x1 - x0 > text.length * 6.6 + 6) out.push(`<text class="cp-chunklabel" x="${(x0 + x1) / 2}" y="${y + 17}" text-anchor="middle">${text}</text>`);
    at += c;
  });
  for (const c of v.cuts) {
    const x = tokX(g, c);
    out.push(`<path class="cp-cut" d="M${x} ${y - 5}V${y + 31}M${x - 4} ${y - 9}L${x + 4} ${y - 9}L${x} ${y - 3}Z"/>`);
  }
  if (v.focus) {
    const x = tokX(g, v.cursor);
    out.push(`<line class="cp-cursor" x1="${x}" x2="${x}" y1="${y - 6}" y2="${y + 32}"/>`);
  }
  out.push(`</g>`);
  out.push(`<text class="cp-axis" x="${g.left - 6}" y="${y + 17}" text-anchor="end">token</text>`);
  for (const t of [0, 1000, 2000, 3000, 4000]) {
    if (g.w < 500 && t % 2000) continue;
    out.push(`<text class="cp-axis" x="${tokX(g, t)}" y="${y + 42}" text-anchor="middle">${fmtTok(t)}</text>`);
  }
  return out.join("");
}

function timeline(g: Geometry, res: Result, s: Summary): string {
  const out: string[] = [];
  const t1 = windowEnd(res);
  const xT = (t: number) => g.left + ((t - T0) / (t1 - T0)) * (g.w - g.left - g.right);
  const x0 = g.left;
  const x1 = g.w - g.right;
  const base = g.iterTop + g.tokH;
  const tokY = (tok: number) => base - (tok / 4096) * g.tokH;
  out.push(`<text class="cp-head" x="${x0}" y="${g.iterTop - 10}">${g.w > 500 ? "Iterations: prompt tokens above the line, running decodes below" : "Iterations: prompt tokens, decodes below"}</text>`);
  for (const tok of [0, 2048, 4096]) {
    out.push(`<text class="cp-axis" x="${x0 - 6}" y="${tokY(tok) + 4}" text-anchor="end">${fmtTok(tok)}</text>`);
  }
  for (const it of res.iterations) {
    if (it.end < T0 || it.start > t1) continue;
    // Clamp to the window, leaving a hairline between iterations.
    const a = Math.max(x0, xT(it.start));
    const w = Math.max(0.6, Math.min(x1, xT(it.end)) - a - 0.6);
    if (it.chunk) out.push(`<rect class="cp-long" x="${a}" y="${tokY(it.chunk)}" width="${w}" height="${base - tokY(it.chunk)}"/>`);
    if (it.other) out.push(`<rect class="cp-other" x="${a}" y="${tokY(it.chunk + it.other)}" width="${w}" height="${tokY(it.chunk) - tokY(it.chunk + it.other)}"/>`);
    if (it.decodes) out.push(`<rect class="cp-dec" x="${a}" y="${base + 2}" width="${w}" height="${it.decodes * 2.6}"/>`);
  }
  out.push(`<line class="cp-base" x1="${x0}" x2="${x1}" y1="${base + 1}" y2="${base + 1}"/>`);
  // Arrival and first token of the long request.
  const arr = xT(SLICE[LONG].arrival);
  const first = xT(res.first[LONG]);
  const yb = base + 36;
  out.push(
    `<line class="cp-mark" x1="${arr}" x2="${arr}" y1="${g.iterTop - 4}" y2="${yb + 4}"/>`,
    `<line class="cp-mark" x1="${first}" x2="${first}" y1="${g.iterTop - 4}" y2="${yb + 4}"/>`,
    `<path class="cp-ttft" d="M${arr} ${yb}H${first}"/>`,
    `<text class="cp-ttftlabel" x="${Math.min(first + 5, x1 - 2)}" y="${yb + 4}" text-anchor="${first + 90 > x1 ? "end" : "start"}">TTFT ${num(s.ttft, 2)} s</text>`,
  );
  // Gaps between consecutive tokens of each request.
  const gy = (gap: number) => g.gapTop + g.gapH - (Math.min(gap, GAP_MAX) / GAP_MAX) * g.gapH;
  out.push(`<text class="cp-head" x="${x0}" y="${g.gapTop - 10}">Gap before each output token, ms</text>`);
  for (const ms of [0, 250, 500]) {
    out.push(
      `<line class="cp-grid" x1="${x0}" x2="${x1}" y1="${gy(ms / 1000)}" y2="${gy(ms / 1000)}"/>`,
      `<text class="cp-axis" x="${x0 - 6}" y="${gy(ms / 1000) + 4}" text-anchor="end">${ms}</text>`,
    );
  }
  const seen = new Set<string>();
  for (const gp of res.gaps) {
    if (gp.t < T0 || gp.t > t1) continue;
    const x = xT(gp.t);
    const y = gy(gp.gap);
    const key = `${x.toFixed(1)}:${y.toFixed(1)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const top = gp.gap === s.maxGap ? " cp-worst" : "";
    out.push(`<circle class="cp-dot${top}" cx="${x}" cy="${y}" r="${top ? 4 : 2.6}"/>`);
  }
  if (s.maxGapAt >= T0 && s.maxGapAt <= t1) {
    const x = xT(s.maxGapAt);
    const right = x + 120 < x1;
    out.push(`<text class="cp-worstlabel" x="${right ? x + 8 : x - 8}" y="${gy(s.maxGap) + 4}" text-anchor="${right ? "start" : "end"}">${Math.round(s.maxGap * 1000)} ms</text>`);
  }
  // Time axis.
  const ty = g.gapTop + g.gapH + 16;
  const step = (t1 - T0) > 1.2 ? 0.5 : 0.2;
  for (let t = Math.ceil(T0 / step) * step; t <= t1 + 1e-9; t += step) {
    out.push(`<text class="cp-axis" x="${xT(t)}" y="${ty}" text-anchor="middle">${num(t, 1)}</text>`);
  }
  out.push(`<text class="cp-axis" x="${x0 - 6}" y="${ty}" text-anchor="end">s</text>`);
  return out.join("");
}

export function svg(g: Geometry, v: View, res: Result, s: Summary, disabled = false): string {
  return `<svg class="cp-svg" viewBox="0 0 ${g.w} ${g.h}" style="aspect-ratio:${g.w}/${g.h}" role="group" aria-label="Cuts in the long prompt, the iterations they produce and the gaps between output tokens">${bar(g, v, disabled)}${timeline(g, res, s)}</svg>`;
}

export function stats(s: Summary): string {
  return [
    ["Chunks", String(s.chunks)],
    ["Request 9 TTFT", `${num(s.ttft, 2)} s`],
    ["Longest gap between tokens", `${Math.round(s.maxGap * 1000)} ms`],
  ]
    .map(([k, val]) => `<span class="cp-stat"><span>${k}</span> <b>${val}</b></span>`)
    .join("");
}

export function render(props: { caption?: string } = {}): string {
  const v = initialView();
  const res = simulate(v.cuts);
  const s = summarize(v.cuts, res);
  return `<figure class="chunked-prefill">
<div class="cp-plot cp-wide" data-part="wide">${svg(LAYOUTS.wide, v, res, s, true)}</div>
<div class="cp-plot cp-narrow" data-part="narrow">${svg(LAYOUTS.narrow, v, res, s, true)}</div>
<div class="cp-foot"><p class="cp-stats" data-part="stats" aria-live="polite">${stats(s)}</p>
<span class="cp-buttons"><button type="button" name="none" disabled>Remove cuts</button><button type="button" name="even" disabled>Cut every 512</button></span></div>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
