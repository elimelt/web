// Markup of the drawing that all four figures share: the fluid link, the wire,
// and lines from the moment the fluid link finishes a packet to the moment the
// wire does. A line that leans right belongs to a late packet.

import type { Fluid, Packet } from "./model.ts";

const HUE: Record<string, string> = { A: "blue", B: "orange", C: "green", D: "purple" };
export const hue = (flow: string): string => `var(--c-${HUE[flow] ?? "orange"})`;

const pc = (x: number, of: number): string => `${((100 * x) / of).toFixed(3)}%`;
/** Microseconds as milliseconds: 2,800 is 2.8 ms. */
export const ms = (t: number): string => `${(Math.round(t / 10) / 100).toLocaleString("en-US")} ms`;
export const bytes = (n: number): string => n.toLocaleString("en-US");
export const name = (p: Packet): string => p.flow + p.k;

const label = (p: Packet, width: number): string => {
  if (width < 0.022) return "";
  return `<b>${p.flow}${width < 0.055 ? `<s>${p.k}</s>` : p.k}</b>`;
};

export function fluidHtml(ps: Packet[], f: Fluid, total: number): string {
  const widest = new Map<number, number>();
  f.pieces.forEach((q, i) => {
    const best = widest.get(q.id);
    if (best === undefined || q.to - q.from > f.pieces[best].to - f.pieces[best].from) widest.set(q.id, i);
  });
  return f.pieces
    .map((q, i) => {
      const p = ps[q.id];
      const ends = Math.abs(q.to - f.finish[q.id]) < 1e-3 ? " fl-end" : "";
      const text = widest.get(q.id) === i && q.part > 0.12 ? label(p, (q.to - q.from) / total) : "";
      return `<i class="fl-strip${ends}" style="--hue:${hue(p.flow)};left:${pc(q.from, total)};width:${pc(q.to - q.from, total)};top:${pc(q.top, 1)};height:${pc(q.part, 1)}">${text}</i>`;
    })
    .join("");
}

/** One line per packet sent. With `about`, the lines of every other flow are faint. */
export function leanHtml(ps: Packet[], f: Fluid, out: (number | undefined)[], total: number, about?: string): string {
  const line = (p: Packet): string => {
    const to = out[p.id];
    if (to === undefined) return "";
    const late = to - f.finish[p.id] > 1;
    return `<line class="${late ? "fl-late" : "fl-ok"}${about && p.flow !== about ? " fl-aside" : ""}" x1="${f.finish[p.id].toFixed(0)}" x2="${to}" y1="0" y2="40"/>`;
  };
  const isLate = (p: Packet) => (out[p.id] ?? 0) - f.finish[p.id] > 1;
  const order = [...ps.filter((p) => !isLate(p)), ...ps.filter(isLate)];
  return `<svg viewBox="0 0 ${total} 40" preserveAspectRatio="none" aria-hidden="true">${order.map(line).join("")}</svg>`;
}

export function wireHtml(ps: Packet[], f: Fluid | null, out: (number | undefined)[], total: number, about?: string): string {
  const by = (p: Packet) => (f && out[p.id] !== undefined ? out[p.id]! - f.finish[p.id] : 0);
  const worst = Math.max(...ps.map(by));
  return ps
    .map((p) => {
      const to = out[p.id];
      if (to === undefined) return "";
      const late = f && to - f.finish[p.id] > 1 ? " fl-is-late" : "";
      const inside = label(p, p.size / total);
      // The packet the figure is about keeps its name when it is too narrow to hold it.
      // So does the latest one on a phone, where narrow blocks lose their digit.
      const latest = !about && worst > 1 && by(p) === worst && p.size / total < 0.055;
      const under = !inside && p.flow === about ? p.flow : latest ? name(p) : "";
      const tag = under ? `<em class="fl-tag${latest ? " fl-latest" : ""}" style="left:${pc(to - p.size / 2, total)}">${under}</em>` : "";
      return `<i class="fl-block${late}" style="--hue:${hue(p.flow)};left:${pc(to - p.size, total)};width:${pc(p.size, total)}">${inside}</i>${tag}`;
    })
    .join("");
}

export function axisHtml(total: number, step = 1000): string {
  const at = Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => i * step);
  return at.map((t) => `<span style="left:${pc(t, total)}${t > 0.96 * total ? ";transform:translateX(-100%)" : ""}">${t / 1000}${t + step > total ? " ms" : ""}</span>`).join("");
}

/** What a screen reader hears of the wire. */
export const spoken = (ps: Packet[], out: (number | undefined)[]): string =>
  `The wire sends ${ps
    .filter((p) => out[p.id] !== undefined)
    .sort((a, b) => out[a.id]! - out[b.id]!)
    .map(name)
    .join(", ") || "nothing yet"}.`;

export interface Plot {
  ps: Packet[];
  f: Fluid;
  out: (number | undefined)[];
  total: number;
  wireName: string;
  fluidName?: string;
  about?: string;
}

export function plotHtml({ ps, f, out, total, wireName, fluidName = "Fluid link", about }: Plot): string {
  return `<p class="fl-name">${fluidName}</p>
<div class="fl-fluid" data-part="fluid" role="img" aria-label="On the fluid link, ${ps.map((p) => `${name(p)} ends at ${ms(f.finish[p.id])}`).join(", ")}.">${fluidHtml(ps, f, total)}</div>
<div class="fl-lean" data-part="lean">${leanHtml(ps, f, out, total, about)}</div>
<div class="fl-wire" data-part="wire" role="img" aria-label="${spoken(ps, out)}">${wireHtml(ps, f, out, total, about)}</div>
<p class="fl-name fl-under" data-part="wire-name">${wireName}</p>
<div class="fl-axis" aria-hidden="true">${axisHtml(total)}</div>`;
}
