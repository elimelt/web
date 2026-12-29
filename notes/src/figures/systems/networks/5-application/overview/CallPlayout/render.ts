// Two plots of one call, over TCP and over UDP: a mark for each packet at the
// height of its delay, and the line at which the listener's player gives up.

import { EVERY, FIRST, RTTS, SHOWN, SLOWEST, delays, heard, missed, type Proto } from "./model.ts";

export const START = { rtt: 100, wait: 75 };
export const MAX_WAIT = 340;

const LEFT = 34;
const STEP = 9.4;
const TOP = 12;
const H = 170;
export const y = (ms: number): number => TOP + H - (ms / SLOWEST) * H;
/** The delay at a height in the plot, for dragging. */
export const waitAt = (h: number): number => Math.round((((TOP + H - h) / H) * SLOWEST) / 5) * 5;
export const WIDTH = 346;
export const HEIGHT = 226;
const f = (v: number) => v.toFixed(1).replace(/\.0$/, "");

export function plotHtml(rtt: number, proto: Proto, wait: number): string {
  const all = delays(rtt, proto).slice(FIRST, FIRST + SHOWN);
  const right = LEFT + SHOWN * STEP;
  const x = (i: number) => LEFT + (i + 0.5) * STEP;
  const ticks = [0, 100, 200, 300].map((ms) => `<path class="cp-tick" d="M${LEFT} ${f(y(ms))}H${f(right)}"/><text class="cp-ms" x="${LEFT - 5}" y="${f(y(ms) + 4)}" text-anchor="end">${ms}</text>`).join("");
  const marks = all.map((d, i) => {
    if (d === null) return `<path class="cp-gone" d="M${f(x(i) - 4)} ${TOP + 2}l8 8m0 -8l-8 8"/><text class="cp-ms" x="${f(x(i) + 9)}" y="${TOP + 10}">never came</text>`;
    return `<circle class="${heard(d, wait) ? "cp-heard" : "cp-late"}" cx="${f(x(i))}" cy="${f(y(d))}" r="3.4"/>`;
  }).join("");
  const strip = all.map((d, i) => `<rect class="${heard(d, wait) ? "cp-heard" : "cp-hole"}" x="${f(LEFT + i * STEP)}" y="${TOP + H + 18}" width="${f(STEP - 1)}" height="13"/>`).join("");
  return `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${aria(rtt, proto, wait)}">${ticks}<text class="cp-ms" x="${LEFT}" y="${TOP + H + 13}">what is heard</text>${marks}${strip}<path class="cp-wait" d="M${LEFT} ${f(y(wait))}H${f(right)}"/><path class="cp-grip" d="M${f(right)} ${f(y(wait))}l9 -6v12z"/></svg>`;
}

function aria(rtt: number, proto: Proto, wait: number): string {
  const all = delays(rtt, proto);
  const came = all.filter((d) => d !== null);
  return `Delay of each packet over ${proto.toUpperCase()}. The slowest took ${Math.round(Math.max(...came))} milliseconds${came.length < all.length ? ", and one never came" : ""}. Played ${wait} milliseconds after they were spoken, ${missed(rtt, proto, wait)} are missing.`;
}

export function verdict(rtt: number, proto: Proto, wait: number): string {
  const n = missed(rtt, proto, wait);
  const all = delays(rtt, proto).length;
  if (n === all) return "nothing is heard";
  return n ? `<b>${n * EVERY} ms</b> missing` : "nothing missing";
}

export function render({ rtt, wait } = START): string {
  const panel = (proto: Proto) => `<div class="cp-panel"><p class="cp-name"><strong>${proto.toUpperCase()}</strong> <span data-part="${proto}-verdict" aria-live="polite">${verdict(rtt, proto, wait)}</span></p><div data-part="${proto}">${plotHtml(rtt, proto, wait)}</div></div>`;
  return `<p class="cp-axis">Delay of each 20 ms of speech, in ms</p>
<div class="cp-panels">${panel("tcp")}${panel("udp")}</div>
<label class="cp-slide"><span>Play each packet <output data-part="wait">${wait} ms</output> after it was spoken</span><input type="range" name="cp-wait" min="0" max="${MAX_WAIT}" step="5" value="${wait}" disabled></label>
<fieldset><legend>Round trip</legend>${RTTS.map((r) => `<label><input type="radio" name="cp-rtt" value="${r}"${r === rtt ? " checked" : ""} disabled> ${r} ms</label>`).join("")}</fieldset>`;
}
