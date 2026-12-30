// Markup of the repair log: the LAN with the root and distance that every switch
// holds, the recorded steps, and which pairs of hosts could hear each other.

import { AT, CABLES, H, HOSTS, NUMBER, SWITCHES, W, box, far, host, line, seat, type End } from "../drawing.ts";
import { LAST, PAIRS, RUNS, at, message, steps, type Change, type Moment } from "./model.ts";

export const CHANGES: [Change, string][] = [
  ["plug", "Plug in S1–S3"],
  ["cut12", "Pull S1–S2"],
  ["cut13", "Pull S1–S3"],
  ["cut23", "Pull S2–S3"],
];

const HOME = { A: "1.1", B: "2.1", C: "3.1" } as const;
const MARK: Partial<Record<string, string>> = { blocking: "blocked", listening: "listening", learning: "learning" };
/** Where the state of a cable port is written, when it isn't open. */
const LABEL: Record<string, [number, number, string]> = {
  "1.3": [76, 182, "start"],
  "1.4": [118, 241, "start"],
  "2.3": [118, 113, "end"],
  "2.4": [242, 113, "start"],
  "3.3": [284, 182, "end"],
  "3.4": [242, 241, "end"],
};

/** While S3 blocks port 3: the two messages whose comparison keeps it blocked. */
export function compared(m: Moment): [string, string][] {
  if (m.port["3.3"] !== "blocking") return [];
  const now = message(m.root[2], m.away[2], 2);
  return m.kept === now ? [["S2 sends", now], ["S3 would send", message(m.root[3], m.away[3], 3)]] : [["S2 now sends", now], ["S3 has kept", m.kept]];
}

export function drawing(change: Change, step: number): string {
  const m = at(RUNS[change], steps(change)[step].at);
  const cables = CABLES.map(([a, b]) => {
    const states = [m.port[a], m.port[b]];
    if (states.includes("disabled")) return "";
    const cls = states.every((x) => x === "forwarding") ? "sr-carries" : "sr-waits";
    return line(AT[a], AT[b], cls);
  }).join("");
  const leads = HOSTS.map((h) => line(AT[HOME[h]], seat(HOME[h]), "sr-carries")).join("");
  const marks = (Object.keys(LABEL) as End[])
    .map((e) => {
      const word = MARK[m.port[e]];
      if (!word || m.port[far(e)!] === "disabled") return "";
      const [x, y, anchor] = LABEL[e];
      const [px, py] = AT[e];
      const bar = m.port[e] === "blocking" ? (px === 302 || px === 58 ? `M${px - 9} ${py - 4}h18` : `M${px + (px < 180 ? 4 : -4)} ${py - 9}v18`) : "";
      return `${bar ? `<path class="sr-bar" d="${bar}"/>` : ""}<text class="sr-state${bar ? " sr-blocked" : ""}" x="${x}" y="${y}" text-anchor="${anchor}">${word}</text>`;
    })
    .join("");
  const ports = (Object.entries(NUMBER) as [End, [number, number]][]).filter(([e]) => Number(e[2]) > 2).map(([e, [x, y]]) => `<text class="lan-port" x="${x}" y="${y}">${e[2]}</text>`).join("");
  const boxes = SWITCHES.map((sw) => box(sw, m.root[sw] === sw ? ["is the root"] : [`root: S${m.root[sw]}`, `${m.away[sw]} away`])).join("");
  const messages = compared(m).map(([who, what], i) => `<text class="sr-who" x="268" y="${34 + i * 38}">${who}</text><text class="sr-says" x="268" y="${50 + i * 38}">${what}</text>`).join("");
  const say = SWITCHES.map((sw) => (m.root[sw] === sw ? `S${sw} names itself as the root` : `S${sw} has S${m.root[sw]} as root, ${m.away[sw]} away`)).concat(compared(m).map(([who, what]) => `${who}: ${what}`)).join(". ");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${say}.">${cables}${leads}${boxes}${ports}${marks}${messages}${HOSTS.map((h) => host(h, HOME[h], "")).join("")}</svg>`;
}

export function stepsHtml(change: Change, step: number, live: boolean): string {
  return steps(change)
    .map((x, i) => `<li><button type="button" data-step="${i}" aria-pressed="${i === step}"${live ? "" : " disabled"}><b>${x.time}</b><span>${x.said}</span></button></li>`)
    .join("");
}

const pct = (t: number): string => `${((Math.min(t, LAST) / LAST) * 100).toFixed(1)}%`;

export function barsHtml(change: Change, step: number): string {
  const run = RUNS[change];
  const rows = PAIRS.map((p) => {
    const gap = run.cut[p];
    const name = `${p[0]}–${p[1]}`;
    const hole = gap ? `<i style="left:${pct(gap[0])};width:${pct(gap[1] - gap[0])}">${Math.round(gap[1] - gap[0])} s cut off</i>` : "";
    return `<div class="sr-pair"><span>${name}</span><div class="sr-line" role="img" aria-label="${name}: ${gap ? `cut off for ${Math.round(gap[1] - gap[0])} seconds` : "never cut off"}">${hole}</div></div>`;
  }).join("");
  return `${rows}<div class="sr-pair sr-axis" aria-hidden="true"><span></span><div class="sr-ticks">${[0, 15, 30, 45, 60].map((t) => `<em style="left:${pct(t)}">${t}${t === 60 ? " s" : ""}</em>`).join("")}<u style="left:${pct(steps(change)[step].at)}"></u></div></div>`;
}

export const choices = (change: Change, live: boolean): string =>
  CHANGES.map(([id, label]) => `<button type="button" data-change="${id}" aria-pressed="${id === change}"${live ? "" : " disabled"}>${label}</button>`).join("");

export function render(): string {
  return `<div class="sr-changes" data-part="changes">${choices("plug", false)}</div>
<div class="sr-lan" data-part="drawing">${drawing("plug", 1)}</div>
<div class="sr-side">
<ol class="sr-steps" data-part="steps">${stepsHtml("plug", 1, false)}</ol>
<div class="sr-bars" data-part="bars">${barsHtml("plug", 1)}</div>
</div>`;
}
