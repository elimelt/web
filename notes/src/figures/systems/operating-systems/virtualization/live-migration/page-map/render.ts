// Markup of the map figure. The opening state is worked out here, so the built
// page and the browser start from the same machine.

import { count } from "#lib/format.ts";
import { Copy, END, PAGES, RATES, SIDE, pause, type Point } from "./model.ts";

export const OPENING = { rate: 12000, at: 6 };

export function opening(): Copy {
  const c = new Copy(OPENING.rate);
  c.run(OPENING.at);
  return c;
}

export type Mode = "held" | "copying" | "down" | "moved";

export interface Run {
  rate: number;
  line: Point[];
  stops: Point[];
}

const s1 = (x: number): string => x.toFixed(1);

export function readout(c: Copy, mode: Mode, downFor = 0): { big: string; small: string } {
  if (mode === "down") return { big: `Down so far: <b>${s1(downFor)} s</b>`, small: `The machine is stopped. ${count(c.left)} pages are still on their way.` };
  if (mode === "moved") return { big: `It was down for <b>${s1(pause(c.stoppedAt!))} s</b>`, small: `${count(c.stoppedAt!)} pages were left when you stopped it. It now runs on the other host.` };
  const now = `${s1(c.t)} s after the start, ${count(c.left)} of ${count(PAGES)} pages are left to send.`;
  return { big: `Stopped now: <b>${s1(pause(c.left))} s</b> down`, small: now };
}

/** What the two buttons say; an empty second one is hidden. */
export function buttons(mode: Mode, t: number): [string, string] {
  if (mode === "down") return ["Moving …", ""];
  if (mode === "moved") return ["Copy it again", ""];
  if (mode === "copying") return ["Stop the machine", "Skip 5 seconds"];
  return ["Stop the machine", t >= END - 0.01 ? "Start over" : "Keep copying"];
}

const W = 300;
const H = 178;
const X0 = 22;
const X1 = 292;
const Y0 = 148;
const Y1 = 26;
const x = (t: number): number => X0 + ((X1 - X0) * t) / END;
const y = (left: number): number => Y0 - ((Y0 - Y1) * pause(left)) / 8;
const n = (v: number): string => v.toFixed(1);

export function plotSvg(runs: Run[], current: number): string {
  const grid = [0, 2, 4, 6, 8]
    .map((s) => `<line class="pm-grid" x1="${X0}" x2="${X1}" y1="${n(Y0 - ((Y0 - Y1) * s) / 8)}" y2="${n(Y0 - ((Y0 - Y1) * s) / 8)}"/><text x="${X0 - 6}" y="${n(Y0 - ((Y0 - Y1) * s) / 8 + 4)}" text-anchor="end">${s}</text>`)
    .join("");
  const ticks = [0, 10, 20, 30].map((t) => `<text x="${n(x(t))}" y="${Y0 + 14}" text-anchor="middle">${t}</text>`).join("");
  const lines = [...runs]
    .sort((a, b) => Number(a.rate === current) - Number(b.rate === current))
    .map((r) => {
      const now = r.rate === current;
      const step = Math.max(1, Math.floor(r.line.length / 100));
      const pts = r.line.filter((_, i) => i % step === 0 || i === r.line.length - 1);
      const end = pts[pts.length - 1];
      const stops = r.stops
        .map((p, i) => {
          const last = i === r.stops.length - 1;
          return `<circle class="pm-stop" cx="${n(x(p.t))}" cy="${n(y(p.left))}" r="${last ? 4 : 2.5}"/>${last && now ? `<text class="pm-stopped" x="${n(Math.min(x(p.t), X1 - 14))}" y="${n(y(p.left) - 8)}" text-anchor="middle">${s1(pause(p.left))} s</text>` : ""}`;
        })
        .join("");
      const last = r.stops[r.stops.length - 1];
      const words = last?.t === end.t ? `${count(r.rate)}: ${s1(pause(last.left))} s` : count(r.rate);
      const name = end.t > 2 && !now ? `<text class="pm-name" x="${n(Math.min(x(end.t) + 4, X1))}" y="${n(y(end.left) - (end.t > 20 ? 5 : -4))}" text-anchor="${end.t > 20 ? "end" : "start"}">${words}</text>` : "";
      const head = now && !stops ? `<circle class="pm-head" cx="${n(x(end.t))}" cy="${n(y(end.left))}" r="3.5"/>` : "";
      return `<g class="${now ? "pm-now" : "pm-past"}"><polyline points="${pts.map((p) => `${n(x(p.t))},${n(y(p.left))}`).join(" ")}"/>${head}${stops}${name}</g>`;
    })
    .join("");
  return `<text x="0" y="11">seconds down, if stopped at that moment</text>${grid}${ticks}<text x="${X1}" y="${H - 2}" text-anchor="end">seconds of copying</text>${lines}`;
}

export function plotLabel(runs: Run[]): string {
  return `Length of the stop against time copied. ${runs
    .map((r) => {
      const end = r.line[r.line.length - 1];
      return `At ${count(r.rate)} writes a second: ${s1(pause(end.left))} seconds after ${s1(end.t)}.`;
    })
    .join(" ")}`;
}

export function render(images: { light: string; dark: string }): string {
  const c = opening();
  const r = readout(c, "held");
  const [first, second] = buttons("held", c.t);
  const alt = "A square of 65,536 dots. The upper three quarters have been sent, and about a third of them written again since. The rest is still waiting.";
  const rates = RATES.map(
    (v) => `<label><input type="radio" name="pm-rate" value="${v}"${v === c.rate ? " checked" : ""} disabled><span>${count(v)}</span></label>`,
  ).join("");
  const run: Run = { rate: c.rate, line: c.line, stops: [] };
  return `<div class="pm-left"><div class="pm-map" data-part="map"><img class="pm-light" src="${images.light}" width="${SIDE}" height="${SIDE}" alt="${alt}"><img class="pm-dark" src="${images.dark}" width="${SIDE}" height="${SIDE}" alt="${alt}"><canvas width="${SIDE}" height="${SIDE}" data-part="canvas" role="img" aria-label="The machine’s memory, one dot for each page" hidden></canvas></div>
<p class="pm-key"><span><i class="pm-sent"></i>sent</span> <span><i class="pm-again"></i>sent, then written again</span> <span><i class="pm-wait"></i>not sent yet</span></p></div>
<div class="pm-right"><fieldset><legend>The machine writes to this many random pages a second</legend>${rates}</fieldset>
<p class="pm-big" data-part="big">${r.big}</p><p class="pm-small" data-part="small">${r.small}</p>
<div class="pm-buttons"><button type="button" data-part="first" class="pm-main" disabled>${first}</button><button type="button" data-part="second" disabled>${second}</button></div>
<svg viewBox="0 0 ${W} ${H}" data-part="plot" role="img" aria-label="${plotLabel([run])}">${plotSvg([run], c.rate)}</svg>
<p class="pm-say" data-part="say" aria-live="polite"></p></div>`;
}
