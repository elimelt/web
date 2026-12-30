// Markup for the silent primary: three lanes on one time axis. P1's lane has the
// two handles, the group's lane shows whose lease it is and every decision, and
// P2's lane is empty until its grant.

import { esc } from "#lib/format.ts";
import { DEFAULT, END, NEVER, SILENT_MAX, SILENT_MIN, STEP, isLate, simulate, type Run } from "./model.ts";

export interface Layout {
  name: "wide" | "narrow";
  w: number;
  x0: number;
  x1: number;
}
export const LAYOUTS: Layout[] = [
  { name: "wide", w: 640, x0: 12, x1: 622 },
  { name: "narrow", w: 350, x0: 10, x1: 338 },
];
const Y = { p1: 58, group: 132, p2: 196, axis: 226 };
const H = 252;
const BAND = 22;

export const xOf = (L: Layout, t: number): number => L.x0 + ((L.x1 - L.x0) * t) / END;
export const tOf = (L: Layout, x: number): number => ((x - L.x0) * END) / (L.x1 - L.x0);
const f = (n: number): string => n.toFixed(1).replace(/\.0$/, "");

const band = (L: Layout, from: number, to: number, y: number, cls: string): string =>
  `<rect class="${cls}" x="${f(xOf(L, from))}" y="${y - BAND / 2}" width="${f(xOf(L, to) - xOf(L, from))}" height="${BAND}"/>`;
/** Text on a patch of paper, so that no line runs through it. */
const patch = (x: number, y: number, text: string, cls: string, anchor: "start" | "middle" | "end"): string => {
  const w = text.length * 6.6 + 4;
  const left = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w + 2 : x - 2;
  return `<rect class="si-patch" x="${f(left)}" y="${y - 11}" width="${f(w)}" height="14"/><text class="${cls}" x="${f(x)}" y="${y}" text-anchor="${anchor}">${text}</text>`;
};
const write = (L: Layout, t: number, y: number, cls: string): string => `<path class="si-write ${cls}" d="M${f(xOf(L, t))} ${y - 6}v12"/>`;

function handle(L: Layout, run: Run, which: "silent" | "wake", live: boolean): string {
  const t = run[which];
  const never = which === "wake" && t >= NEVER;
  const x = xOf(L, t);
  const text = which === "silent" ? `${run.wake >= NEVER ? "crashes" : "pauses"} at ${f(t)} s` : never ? "never wakes" : `wakes at ${f(t)} s`;
  // The labels stand side by side: the first ends at its handle, the second starts at its own, and neither runs into the other.
  const first = Math.max(xOf(L, run.silent) + 3, L.x0 + 88);
  const end = which === "silent" || x > L.w - 95;
  const at = which === "silent" ? first : end ? x + 3 : Math.max(x - 3, first + 9);
  // The label can be pulled as well: it is the only part to take hold of when the two bars touch.
  const wide = text.length * 6.6;
  const label = `<rect class="si-hit" x="${f(end ? at - wide : at)}" y="${Y.p1 - 38}" width="${f(wide)}" height="22"/>`;
  const aria = live
    ? ` tabindex="0" role="slider" aria-label="${which === "silent" ? "When P1 pauses" : "When P1 wakes"}" aria-valuemin="${which === "silent" ? SILENT_MIN : run.silent + STEP}" aria-valuemax="${which === "silent" ? SILENT_MAX : NEVER}" aria-valuenow="${t}" aria-valuetext="${never ? "never" : `${f(t)} seconds`}"`
    : "";
  return `<g class="si-handle" data-handle="${which}"${aria}><rect class="si-hit" x="${f(x - 16)}" y="${Y.p1 - 24}" width="32" height="48"/>${label}<rect class="si-grip" x="${f(x - 3)}" y="${Y.p1 - 16}" width="6" height="32" rx="3"/><text x="${f(at)}" y="${Y.p1 - 22}" text-anchor="${end ? "end" : "start"}">${text}</text></g>`;
}

export function svg(L: Layout, run: Run, live = false): string {
  const p: string[] = [];
  const x = (t: number) => f(xOf(L, t));
  const wide = L.name === "wide";
  for (let t = 0; t <= END; t += 5) {
    p.push(`<path class="si-grid" d="M${x(t)} ${Y.p1 - 14}V${Y.axis - 6}"/><text class="si-tick" x="${x(t)}" y="${Y.axis + 8}" text-anchor="${t === 0 ? "start" : t === END ? "end" : "middle"}">${t}${t === END ? " s" : ""}</text>`);
  }

  p.push(`<text class="si-name" x="${L.x0}" y="12">P1 ${wide ? "writes while its own timer shows a valid lease" : "writes while its timer allows"}</text>`);
  for (const [a, b] of run.may1) p.push(band(L, a, b, Y.p1, "si-one"));
  for (const t of run.writes1) p.push(write(L, t, Y.p1, "si-w1"));
  p.push(band(L, run.silent, run.wake, Y.p1, "si-silence"));
  const wideEnough = xOf(L, run.wake) - xOf(L, run.silent);
  if (wideEnough > 56) p.push(`<text class="si-in" x="${f(xOf(L, run.silent) + 9)}" y="${Y.p1 + 4}">${run.wake >= NEVER ? "crashed" : "paused"}</text>`);

  p.push(`<text class="si-name" x="${L.x0}" y="${Y.group - 19}">The group${wide ? ": current lease holder, with a dot per vote" : ", a dot per vote"}</text>`);
  p.push(band(L, 0, run.grant ?? END, Y.group, "si-one"));
  if (run.grant !== null) p.push(band(L, run.grant, END, Y.group, "si-two"));
  for (const t of run.decisions) p.push(`<circle class="si-vote" cx="${f(Math.max(xOf(L, t), L.x0 + 5))}" cy="${Y.group}" r="3.5"/>`);

  if (run.grant !== null) {
    p.push(band(L, run.grant, END, Y.p2, "si-two"));
    for (const t of run.writes2) p.push(write(L, t, Y.p2, "si-w2"));
    p.push(`<path class="si-grant" d="M${x(run.grant)} ${Y.group - BAND / 2 - 3}V${Y.p2 + BAND / 2}"/>`);
  }
  p.push(`<text class="si-name" x="${L.x0}" y="${Y.p2 + 4}">P2</text>`);
  const g1 = run.silent + run.gap;
  p.push(`<path class="si-gap" d="M${x(run.silent)} ${Y.p2 - 9}v8M${x(run.silent)} ${Y.p2 - 5}H${x(g1)}M${x(g1)} ${Y.p2 - 9}v8"/>`);
  // A short gap at the start would put the text over P2's name.
  p.push(patch(Math.max((xOf(L, run.silent) + xOf(L, g1)) / 2, L.x0 + (wide ? 82 : 58)), Y.p2 + 12, wide ? `no service, ${f(run.gap)} s` : `${f(run.gap)} s gap`, "si-gap-text", "middle"));

  if (run.held !== null) {
    const late = isLate(run);
    const hx = xOf(L, run.held);
    const cls = late ? "si-late" : "si-fine";
    const end = hx > L.w - 100;
    p.push(`<path class="si-fall ${cls}" d="M${f(hx)} ${Y.p1 + 16}V${late ? Y.p2 + BAND / 2 : Y.p1 + 28}"/><path class="si-held ${cls}" d="M${f(hx)} ${Y.p1 + 19}l6 6l-6 6l-6 -6z"/>`);
    p.push(patch(hx + (end ? -11 : 11), Y.p1 + 29, late ? "late write" : "held write", `si-held-text ${cls}`, end ? "end" : "start"));
  }
  p.push(handle(L, run, "silent", live), handle(L, run, "wake", live));
  return `<svg class="si-svg si-${L.name}" data-layout="${L.name}" viewBox="0 0 ${L.w} ${H}" role="group" aria-label="${esc(readout(run))}">${p.join("")}</svg>`;
}

export function readout(run: Run): string {
  if (run.grant === null) return `P1 wakes before the group has granted P2 a lease, sends the held write and renews its own lease. The write is safe, because P1 is still the only primary.`;
  const start = `The group last heard from P1 at ${f(run.renewed)} s and gives P2 the lease at ${f(run.grant)} s.`;
  if (run.held === null) return `${start} P1 has crashed and sends nothing more.`;
  return `${start} P1 wakes at ${f(run.wake)} s and sends the write that it checked before the pause, while P2 is the primary.`;
}

export const plot = (run: Run, live = false): string => LAYOUTS.map((L) => svg(L, run, live)).join("");

export function render(): string {
  const run = simulate(DEFAULT);
  return `<div class="si-plot" data-part="plot">${plot(run)}</div>
<p class="si-read" data-part="read" aria-live="polite">${readout(run)}</p>
<p class="si-key">Model: a 10 s lease renewed every 3 s, which P1 counts as 9 s and the group as 11 s; one write a second; no message delay.</p>`;
}
