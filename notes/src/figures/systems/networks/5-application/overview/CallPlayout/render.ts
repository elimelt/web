// Two plots of one call, over TCP and over UDP: a mark for each packet at the
// height of its delay, and the line at which the listener's player gives up.

import { EVERY, FIRST, RTTS, SHOWN, SLOWEST, arrivals, delays, heard, heldBack, missed, type Proto } from "./model.ts";

export const START = { rtt: 100, wait: 75 };
export const MAX_WAIT = 340;

const LEFT = 34;
const STEP = 9.4;
const TOP = 12;
const H = 140;
export const y = (ms: number): number => TOP + H - (ms / SLOWEST) * H;
/** The delay at a height in the plot, for dragging. */
export const waitAt = (h: number): number => Math.round((((TOP + H - h) / H) * SLOWEST) / 5) * 5;
export const WIDTH = 346;
export const HEIGHT = TOP + H + 34;
const f = (v: number) => v.toFixed(1).replace(/\.0$/, "");

/** Words where the line that one drags can run, `wide` units long, on paper so that it doesn't show between them. */
const over = (x: number, y: number, wide: number, words: string): { back: string; text: string } => ({
  back: `<rect class="cp-back" x="${f(x - 3)}" y="${f(y - 11)}" width="${wide + 6}" height="15"/>`,
  text: `<text class="cp-ms" x="${f(x)}" y="${f(y)}">${words}</text>`,
});

export function plotHtml(rtt: number, proto: Proto, wait: number): string {
  const all = delays(rtt, proto).slice(FIRST, FIRST + SHOWN);
  const right = LEFT + SHOWN * STEP;
  const x = (i: number) => LEFT + (i + 0.5) * STEP;
  const ticks = [0, 100, 200, 300].map((ms) => `<path class="cp-tick" d="M${LEFT} ${f(y(ms))}H${f(right)}"/><text class="cp-ms" x="${LEFT - 5}" y="${f(y(ms) + 4)}" text-anchor="end">${ms}</text>`).join("");
  const lost = all.flatMap((d, i) => (d === null ? [i] : []));
  const gone = lost.map((i) => `<path class="cp-gone" d="M${f(x(i) - 4)} ${TOP + 2}l8 8m0 -8l-8 8"/>`).join("");
  const words = lost.map((i) => over(x(i) + 9, TOP + 10, 24, "lost"));
  const marks = all.map((d, i) => {
    if (d === null) return "";
    return `<circle class="${heard(d, wait) ? "cp-heard" : "cp-late"}" cx="${f(x(i))}" cy="${f(y(d))}" r="3.4"/>`;
  }).join("");
  // A held packet: a small mark where it arrived, and a line up to when the program got it.
  const held = all.flatMap((d, i) => (heldBack(rtt, proto, FIRST + i) ? [{ i, read: d!, came: arrivals(rtt, proto)[FIRST + i]! }] : []));
  const waits = held.map(({ i, read, came }) => `<path class="cp-held" d="M${f(x(i))} ${f(y(came))}V${f(y(read) + 3.4)}"/><circle class="cp-came" cx="${f(x(i))}" cy="${f(y(came))}" r="2"/>`).join("");
  // Beside the slope, two thirds of the way up, clear of every mark.
  if (held.length) {
    const [first, last] = [held[0], held.at(-1)!];
    const ms = last.read + (first.read - last.read) * 0.65;
    const at = first.i + (first.read - ms) / EVERY;
    words.push(over(x(at) + 10, y(ms) + 1, 117, "arrived, but held back"));
  }
  const strip = all.map((d, i) => `<rect class="${heard(d, wait) ? "cp-heard" : "cp-hole"}" x="${f(LEFT + i * STEP)}" y="${TOP + H + 18}" width="${f(STEP - 1)}" height="13"/>`).join("");
  return `<svg class="cp-plot" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${aria(rtt, proto, wait)}">${ticks}<text class="cp-ms" x="${LEFT}" y="${TOP + H + 13}">what is heard</text>${waits}<path class="cp-wait" d="M${LEFT} ${f(y(wait))}H${f(right)}"/>${words.map((w) => w.back).join("")}${marks}${strip}${gone}${words.map((w) => w.text).join("")}<path class="cp-grip" d="M${f(right)} ${f(y(wait))}l9 -6v12z"/></svg>`;
}

function aria(rtt: number, proto: Proto, wait: number): string {
  const all = delays(rtt, proto);
  const came = all.filter((d) => d !== null);
  return `Delay of each packet over ${proto.toUpperCase()}. The slowest took ${Math.round(Math.max(...came))} milliseconds${came.length < all.length ? ", and one was lost" : ""}. Played ${wait} milliseconds after they were sent, ${missed(rtt, proto, wait)} are not heard.`;
}

export function verdict(rtt: number, proto: Proto, wait: number): string {
  const n = missed(rtt, proto, wait);
  const all = delays(rtt, proto).length;
  if (n === all) return "<b>nothing is heard</b>";
  return n ? `<b>${n * EVERY} ms</b> not heard` : "everything is heard";
}

export function render({ rtt, wait } = START): string {
  const panel = (proto: Proto) => `<div class="cp-panel"><p class="cp-name"><strong>${proto.toUpperCase()}</strong> <span data-part="${proto}-verdict" aria-live="polite">${verdict(rtt, proto, wait)}</span></p><div data-part="${proto}">${plotHtml(rtt, proto, wait)}</div></div>`;
  return `<p class="cp-axis">Each dot is a packet. Its height is the time in ms until the program had it. Hollow dots came too late to be played.</p>
<div class="cp-panels">${panel("tcp")}${panel("udp")}</div>
<label class="cp-slide"><span>Play each packet <output data-part="wait">${wait} ms</output> after it was sent</span><input type="range" name="cp-wait" min="0" max="${MAX_WAIT}" step="5" value="${wait}" disabled></label>
<fieldset class="cp-trips"><legend>Round trip</legend>${RTTS.map((r) => `<label><input type="radio" name="cp-rtt" value="${r}"${r === rtt ? " checked" : ""} disabled> ${r} ms</label>`).join("")}</fieldset>`;
}
