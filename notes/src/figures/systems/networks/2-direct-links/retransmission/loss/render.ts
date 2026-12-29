// Share of the link that carries new data against the sender's window, for one
// loss rate: lines from the slot model, dots from runs over real sockets.

import data from "./data.json" with { type: "json" };

export const LOSSES = ["0.0", "0.02", "0.05", "0.1", "0.2"] as const;
export type Loss = (typeof LOSSES)[number];
export const OPENS: Loss = "0.05";
export const ROUND = 9, STALL = 21;

const W = 350, H = 218, X0 = 30, X1 = 250, Y0 = 184, Y1 = 18, LAST = 32;
const x = (w: number): number => X0 + ((w - 1) / (LAST - 1)) * (X1 - X0);
const y = (u: number): number => Y0 - u * (Y0 - Y1);
export const percent = (u: number): string => `${Math.round(u * 100)}%`;

type Dot = { proto: string; W: number; p: number; mean: number };

export function plotHtml(p: Loss): string {
  const gbn = data.lines.gbn[p], sr = data.lines.sr[p];
  const line = (cls: string, ys: number[]) => `<polyline class="${cls}" points="${ys.map((u, i) => `${x(i + 1).toFixed(1)},${y(u).toFixed(1)}`).join(" ")}"/>`;
  const dots = (data.dots as Dot[])
    .filter((d) => d.p === Number(p))
    .map((d) => `<circle class="al-${d.proto}" cx="${x(d.W).toFixed(1)}" cy="${y(d.mean).toFixed(1)}" r="3.2"><title>${d.proto === "sr" ? "Selective Repeat" : "Go-Back-N"}, window ${d.W}: ${percent(d.mean)} measured</title></circle>`)
    .join("");
  const same = sr.at(-1)! - gbn.at(-1)! < 0.02;
  const label = (name: string, u: number, cls: string, dy = 0) =>
    `<text class="${cls}" x="${X1 + 7}" y="${y(u) + dy}">${name}</text><text class="${cls} al-end" x="${X1 + 7}" y="${y(u) + dy + 14}">${percent(u)}</text>`;
  const labels = same ? label("Both", sr.at(-1)!, "al-tsr", 2) : label("Selective Repeat", sr.at(-1)!, "al-tsr", 2) + label("Go-Back-N", gbn.at(-1)!, "al-tgbn", 2);
  return line("al-gbn", gbn) + line("al-sr", sr) + dots + labels;
}

export function render(): string {
  const grid = [0, 0.5, 1].map((u) => `<path class="al-grid" d="M${X0} ${y(u)}H${X1}"/><text class="al-tick" x="${X0 - 5}" y="${y(u) + 3.5}" text-anchor="end">${u * 100}%</text>`).join("");
  const marks = [[ROUND, "one round trip"], [STALL, "timer + round trip"]]
    .map(([w, t]) => `<path class="al-mark" d="M${x(w as number)} ${Y1}V${Y0}"/><text class="al-tick" x="${x(w as number)}" y="${Y1 - 6}" text-anchor="middle">${t}</text><text class="al-tick" x="${x(w as number)}" y="${Y0 + 14}" text-anchor="middle">${w}</text>`)
    .join("");
  const ends = [1, LAST].map((w) => `<text class="al-tick" x="${x(w)}" y="${Y0 + 14}" text-anchor="middle">${w}</text>`).join("");
  return `<p class="al-pick" role="group" aria-label="Frames lost">Frames lost ${LOSSES.map((l) => `<button type="button" name="loss" value="${l}" aria-pressed="${l === OPENS}" disabled>${Number(l) * 100}%</button>`).join("")}</p>
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Share of the link used against the sender’s window. Go-Back-N stops gaining at a window of one round trip, 9 frames. Selective Repeat gains until about 21.">
${grid}${marks}${ends}<text class="al-tick" x="${(x(ROUND) + x(STALL)) / 2}" y="${Y0 + 29}" text-anchor="middle">sender’s window, in frames</text>
<g data-part="plot">${plotHtml(OPENS)}</g></svg>
<p class="al-cap">Share of the link’s time that delivers a new frame. Lines are simulated, dots are measured over sockets.</p>`;
}
