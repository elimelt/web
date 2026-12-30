import { PROGRAMS, even, shortWins, single } from "./model.ts";

const W = 400;
const H = 296;
const [L, T, R, B] = [38, 12, 392, 252];
const X = 0.7;
const Y = 0.48;
const x = (v: number) => L + ((R - L) * v) / X;
const y = (v: number) => B - ((B - T) * v) / Y;
/** Programs worth a name, and where the name goes. */
const NAMES: Record<string, [number, number, string]> = {
  nsichneu: [-9, 4, "end"], tarfind: [-5, -9, "start"], huffbench: [0, -9, "middle"], md5sum: [0, -9, "middle"], "aha-mont64": [9, 4, "start"], "nettle-aes": [0, -9, "middle"], "matmult-int": [8, 4, "start"],
};

export function plot(register: number): string {
  const e = even(register);
  // The line loads - branches = e, cut to the frame, and the side where branches win.
  const line = `${x(e)},${y(0)} ${x(e + Y)},${y(Y)}`;
  const dots = PROGRAMS.map((p) => {
    const win = shortWins(p, register);
    const n = NAMES[p.name];
    const at = n && `x="${x(p.loads) + n[0]}" y="${y(p.branches) + n[1]}" text-anchor="${n[2]}">${p.name}</text>`;
    const label = n ? `<text class="halo" aria-hidden="true" ${at}<text ${at}` : "";
    return `<circle class="${win ? "win" : ""}" cx="${x(p.loads)}" cy="${y(p.branches)}" r="4.6"><title>${p.name}: ${(100 * p.loads).toFixed(1)}% loads, ${(100 * p.branches).toFixed(1)}% branches</title></circle>${label}`;
  }).join("");
  const ticks = [0, 0.2, 0.4, 0.6].map((v) => `<line class="tick" x1="${x(v)}" y1="${B}" x2="${x(v)}" y2="${B + 4}"/><text class="axis" x="${x(v)}" y="${B + 17}" text-anchor="middle">${100 * v}%</text>`).join("") +
    [0.2, 0.4].map((v) => `<line class="tick" x1="${L - 4}" y1="${y(v)}" x2="${L}" y2="${y(v)}"/><text class="axis" x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${100 * v}%</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${summary(register).replace(/<[^>]*>/g, "")}"><defs><clipPath id="lb-frame"><rect x="${L}" y="${T}" width="${R - L}" height="${B - T}"/></clipPath></defs>
<g clip-path="url(#lb-frame)"><polygon class="side" points="${x(-1)},${y(0)} ${line} ${x(-1)},${y(Y)}"/><polyline class="even" points="${line}"/></g>
<polyline class="frame" points="${L},${T} ${L},${B} ${R},${B}"/>${ticks}
<text class="axis" x="${R}" y="${B + 36}" text-anchor="end">loads, share of instructions</text><text class="axis" x="${L + 6}" y="${T + 14}">conditional branches</text>
${dots}</svg>`;
}

export function summary(register: number): string {
  const wins = PROGRAMS.filter((p) => shortWins(p, register)).length;
  return `Single cycle ${single(register)} ps, multicycle 200 ps per cycle: <b>${wins === 0 ? "none" : wins === 18 ? "all" : wins} of the 18</b> programs ${wins === 1 ? "is" : "are"} faster on the multicycle design.`;
}

export const render = (): string => `<div data-part="plot">${plot(100)}</div>
<p class="lb-sum" data-part="summary" aria-live="polite">${summary(100)}</p>
<label>Reading or writing a register takes <b data-part="value">100 ps</b><input type="range" name="register" min="50" max="150" step="5" value="100" disabled></label>`;
