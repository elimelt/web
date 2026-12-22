// Markup for the stride join figure: a timeline whose lanes the reader clicks
// to make clients join, sleep and wake, above each rule's error per client.
// The build renders it from the opening scenario; the client redraws the same
// SVG from these functions after every edit. Two layouts are drawn, one for
// the page width and one for a phone, and CSS shows one of them.

import { esc, num } from "../../shared/format";
import { CLIENTS, K, RULES, simulate, runnable, START, type Rule, type Run, type Toggles } from "./model";

export interface Geometry {
  w: number;
  left: number;
  right: number;
  lane: number;
  laneGap: number;
  top: number;
  panel: number;
  panelGap: number;
  font: number;
}

export const LAYOUTS: Record<"wide" | "narrow", Geometry> = {
  wide: { w: 640, left: 74, right: 92, lane: 20, laneGap: 6, top: 30, panel: 74, panelGap: 34, font: 11 },
  narrow: { w: 360, left: 40, right: 52, lane: 22, laneGap: 6, top: 30, panel: 70, panelGap: 34, font: 11 },
};

export const RULE_LABEL: Record<Rule, string> = {
  global: "Stride, joins and wakes at the global pass",
  naive: "Stride, new pass from zero, sleepers keep theirs",
  lottery: "Lottery, seed 1",
};

const COLOR = ["var(--fig-blue)", "var(--fig-orange)", "var(--fig-green)", "var(--fig-purple)"];

export const xOf = (g: Geometry, q: number): number => g.left + (q / K) * (g.w - g.left - g.right);
/** The quantum under an x coordinate, clamped to the run. */
export const qOf = (g: Geometry, x: number): number =>
  Math.max(0, Math.min(K - 1, Math.floor(((x - g.left) / (g.w - g.left - g.right)) * K)));
export const laneY = (g: Geometry, i: number): number => g.top + i * (g.lane + g.laneGap);
const lanesBottom = (g: Geometry): number => laneY(g, CLIENTS.length) + 8;
const panelY = (g: Geometry, r: number): number => lanesBottom(g) + 26 + r * (g.panel + g.panelGap);
export const height = (g: Geometry): number => panelY(g, RULES.length) - g.panelGap + 26;

export interface View {
  toggles: Toggles;
  /** Keyboard cursor per lane, shown while that lane has focus. */
  cursor: number[];
  focus: number;
}

export const initialView = (): View => ({ toggles: START.map((t) => t.slice()), cursor: [0, 0, 20, 40], focus: -1 });

function lanes(g: Geometry, v: View, disabled: boolean): string {
  const out: string[] = [];
  for (let i = 0; i < CLIENTS.length; i++) {
    const c = CLIENTS[i];
    const y = laneY(g, i);
    const pins = v.toggles[i];
    const states = pins.map((t, j) => (j === 0 ? "joins" : j % 2 ? "sleeps" : "wakes") + ` at ${t}`).join(", ");
    const label = `Client ${c.name}, ${c.tickets} tickets: ${states || "never runnable"}. Arrow keys move the cursor, Enter adds or removes an event at quantum ${v.cursor[i]}.`;
    out.push(
      `<g class="sj-lane" data-lane="${i}" ${disabled ? "" : 'tabindex="0" '}role="slider" aria-valuemin="0" aria-valuemax="${K - 1}" aria-valuenow="${v.cursor[i]}" aria-label="${esc(label)}">`,
      `<rect class="sj-hit" x="${g.left}" y="${y - 3}" width="${g.w - g.left - g.right}" height="${g.lane + 6}"/>`,
      `<line class="sj-track" x1="${g.left}" x2="${g.w - g.right}" y1="${y + g.lane / 2}" y2="${y + g.lane / 2}"/>`,
      `<text class="sj-name" x="${g.left - 8}" y="${y + g.lane / 2 + 4}" text-anchor="end" style="fill:${COLOR[i]}">${c.name}·${c.tickets}</text>`,
    );
    // Runnable stretches.
    let start = -1;
    for (let q = 0; q <= K; q++) {
      const on = q < K && runnable(v.toggles, i, q);
      if (on && start < 0) start = q;
      if (!on && start >= 0) {
        out.push(`<rect class="sj-on" x="${xOf(g, start)}" y="${y + 3}" width="${xOf(g, q) - xOf(g, start)}" height="${g.lane - 6}" rx="3" style="fill:${COLOR[i]}"/>`);
        start = -1;
      }
    }
    pins.forEach((t, j) => {
      const x = xOf(g, t);
      const kind = j % 2 ? "sleep" : "join";
      out.push(`<g class="sj-pin sj-${kind}"><line x1="${x}" x2="${x}" y1="${y - 2}" y2="${y + g.lane + 2}"/><circle cx="${x}" cy="${y - 2}" r="3.2"/></g>`);
    });
    if (v.focus === i) {
      const x = xOf(g, v.cursor[i] + 0.5);
      out.push(`<line class="sj-cursor" x1="${x}" x2="${x}" y1="${y - 4}" y2="${y + g.lane + 4}"/>`);
    }
    out.push(`</g>`);
  }
  // Quantum axis above the lanes.
  for (let q = 0; q <= K; q += 20) {
    out.push(`<text class="sj-tick" x="${xOf(g, q)}" y="${g.top - 9}" text-anchor="middle">${q}</text>`);
  }
  out.push(`<text class="sj-tick" x="${g.left - 8}" y="${g.top - 9}" text-anchor="end">${g.w > 500 ? "quantum" : "q"}</text>`);
  return out.join("");
}

function panel(g: Geometry, r: number, rule: Rule, run: Run): string {
  const y0 = panelY(g, r);
  const h = g.panel;
  const lim = Math.max(2, Math.ceil(Math.max(...run.worst)));
  const yOf = (e: number) => y0 + h / 2 - (e / lim) * (h / 2);
  const x0 = g.left;
  const x1 = g.w - g.right;
  const out: string[] = [];
  out.push(`<text class="sj-title" x="${x0}" y="${y0 - 14}">${esc(RULE_LABEL[rule])}</text>`);
  // Strip of who ran.
  run.ran.forEach((who, q) => {
    if (who >= 0) out.push(`<rect x="${xOf(g, q)}" y="${y0 - 9}" width="${xOf(g, q + 1) - xOf(g, q) + 0.3}" height="5" style="fill:${COLOR[who]}"/>`);
  });
  out.push(
    `<rect class="sj-band" x="${x0}" y="${yOf(1)}" width="${x1 - x0}" height="${yOf(-1) - yOf(1)}"/>`,
    `<line class="sj-zero" x1="${x0}" x2="${x1}" y1="${yOf(0)}" y2="${yOf(0)}"/>`,
    `<line class="sj-axis" x1="${x0}" x2="${x0}" y1="${y0}" y2="${y0 + h}"/>`,
    `<text class="sj-tick" x="${x0 - 5}" y="${yOf(lim) + 4}" text-anchor="end">+${lim}</text>`,
    `<text class="sj-tick" x="${x0 - 5}" y="${yOf(0) + 4}" text-anchor="end">0</text>`,
    `<text class="sj-tick" x="${x0 - 5}" y="${yOf(-lim) + 4}" text-anchor="end">${num(-lim, 0)}</text>`,
  );
  run.err.forEach((e, i) => {
    const d = e.map((v, k) => `${k ? "L" : "M"}${xOf(g, k).toFixed(1)} ${yOf(v).toFixed(1)}`).join("");
    out.push(`<path class="sj-err" d="${d}" style="stroke:${COLOR[i]}"/>`);
  });
  // Worst error per client, on the right.
  const worstMax = Math.max(...run.worst);
  out.push(`<text class="sj-tick" x="${x1 + 8}" y="${y0 + 2}">max |error|</text>`);
  run.worst.forEach((w, i) => {
    const big = w === worstMax && w > 1.5 ? " sj-big" : "";
    out.push(`<text class="sj-worst${big}" x="${x1 + 8}" y="${y0 + 16 + i * 14}" style="fill:${COLOR[i]}">${CLIENTS[i].name} ${num(w, 1)}</text>`);
  });
  return out.join("");
}

export function svg(g: Geometry, v: View, disabled = false): string {
  const runs = RULES.map((rule) => simulate(v.toggles, rule));
  const h = height(g);
  return `<svg class="sj-svg" viewBox="0 0 ${g.w} ${h}" style="aspect-ratio:${g.w}/${h}" role="group" aria-label="Client timelines and each rule's error per client">${lanes(g, v, disabled)}${RULES.map((rule, r) => panel(g, r, rule, runs[r])).join("")}</svg>`;
}

export function summary(v: View): string {
  const [glob, naive] = [simulate(v.toggles, "global"), simulate(v.toggles, "naive")];
  const gw = Math.max(...glob.worst);
  const nw = Math.max(...naive.worst);
  const who = naive.worst.indexOf(nw);
  return `Largest error: ${num(gw, 2)} quanta with the global pass, ${num(nw, 2)} (client ${CLIENTS[who].name}) when passes start from zero.`;
}

export function render(props: { caption?: string } = {}): string {
  const v = initialView();
  return `<figure class="stride-join">
<div class="sj-plot sj-wide" data-part="wide">${svg(LAYOUTS.wide, v, true)}</div>
<div class="sj-plot sj-narrow" data-part="narrow">${svg(LAYOUTS.narrow, v, true)}</div>
<div class="sj-foot"><p class="sj-summary" data-part="summary" aria-live="polite">${esc(summary(v))}</p>
<span class="sj-buttons"><button type="button" name="clear" disabled>Clear events</button><button type="button" name="example" disabled>Opening example</button></span></div>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
