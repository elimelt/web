// Markup of the slow reader: time runs to the right and ends now. The server
// is the strip on top, the receiver the strip below, and every segment is a
// line slanting between them.

import { count } from "#lib/format.ts";
import { BYTES_PER_MS, Connection, HEADER, MSS, ONE_WAY, ROOM, type Packet, type Step } from "./model.ts";

export const SPAN = 10_000; // ms of history in view
export const ASLEEP = 10_000; // ms the program has slept when the page opens
const STRIP = 70;
const GAP = 84;
export const HEIGHT = 2 * STRIP + GAP;
const FULL = 60; // height of a strip that stands for the whole buffer

export function opening(): Connection {
  const c = new Connection();
  c.advance(ASLEEP);
  return c;
}

const x = (t: number, now: number): number => ((t - now + SPAN) / SPAN) * 1000;
const f = (v: number): string => v.toFixed(1);

/** A step line as a filled area that stands on `base`. */
function area(steps: Step[], now: number, base: number): string {
  let d = "";
  let from = -1;
  steps.forEach((s, i) => {
    const a = Math.max(0, x(s.t, now));
    const b = i + 1 < steps.length ? x(steps[i + 1].t, now) : 1000;
    if (b <= 0 || !s.v) return;
    if (from < 0) from = a;
    const h = Math.max(1.5, (s.v / ROOM) * FULL);
    d += `M${f(a)} ${base}V${f(base - h)}H${f(b)}V${base}Z`;
  });
  return d;
}

function line(p: Packet, now: number): string {
  const down = p.from === "sender";
  const y0 = down ? STRIP : STRIP + GAP;
  const y1 = down ? STRIP + GAP : STRIP;
  const end = p.lost ? p.sent + ONE_WAY / 2 : p.due;
  if (end < now - SPAN || p.sent > now) return "";
  const share = Math.min(1, (now - p.sent) / (p.due - p.sent), p.lost ? 0.5 : 1);
  const t = p.sent + (p.due - p.sent) * share;
  const cls = p.lost ? "lost" : p.kind === "data" ? (p.len < MSS ? "small" : "data") : p.kind === "probe" ? "probe" : "ack";
  return `<line class="fc-${cls}" x1="${f(x(p.sent, now))}" y1="${y0}" x2="${f(x(t, now))}" y2="${f(y0 + (y1 - y0) * share)}"/>`;
}

export function chart(c: Connection): string {
  const { now } = c;
  const calls = c.calls.filter((k) => k.got && k.t > now - SPAN).map((k) => `<line class="fc-call" x1="${f(x(k.t, now))}" x2="${f(x(k.t, now))}" y1="${HEIGHT + 2}" y2="${HEIGHT + 9}"/>`);
  let ticks = "";
  for (let s = Math.ceil((now - SPAN) / 2000) * 2; s * 1000 <= now; s += 2) {
    if (s >= 0) ticks += `<line class="fc-grid" x1="${f(x(s * 1000, now))}" x2="${f(x(s * 1000, now))}" y1="0" y2="${HEIGHT}"/>`;
  }
  const born = f(Math.max(0, x(0, now)));
  return `<path class="fc-unread" d="M${born} ${HEIGHT}V${HEIGHT - FULL}H1000V${HEIGHT}Z"/>${ticks}
<path class="fc-heard" d="${area(c.heard, now, STRIP)}"/><path class="fc-room" d="${area(c.room, now, HEIGHT)}"/>
<line class="fc-shore" x1="0" x2="1000" y1="${STRIP}" y2="${STRIP}"/><line class="fc-shore" x1="0" x2="1000" y1="${HEIGHT}" y2="${HEIGHT}"/>
${c.packets.map((p) => line(p, now)).join("")}${calls.join("")}`;
}

/** Labels that must not stretch with the drawing. */
export function marks(c: Connection): string {
  const { now } = c;
  let out = "";
  for (let s = Math.ceil((now - SPAN) / 2000) * 2; s * 1000 <= now; s += 2) {
    const left = x(s * 1000, now) / 10;
    if (s >= 0 && left < 97 && (left > 3 || !left)) out += `<span class="fc-time${left ? "" : " fc-first"}" style="left:${left.toFixed(2)}%">${s} s</span>`;
  }
  for (const p of c.packets) {
    if (!p.lost || now < p.sent + ONE_WAY / 2) continue;
    const left = x(p.sent + ONE_WAY / 2, now) / 10;
    // The word stands on the side where there is room for it.
    if (left > 0) out += `<span class="fc-cross${left > 85 ? " fc-late" : ""}" style="left:${left.toFixed(2)}%">×<i>lost</i></span>`;
  }
  return out;
}

const probeIn = (ms: number): string => `The server’s next window probe leaves in ${(ms / 1000).toFixed(1)} s.`;
const bytes = (n: number): string => (n === 1 ? "1 byte" : `${count(n)} bytes`);

const unheard = (free: number): string => `The window update was lost. ${bytes(free)} free, but the server has the old window.`;
const tooLittle = (free: number): string => `${bytes(free)} free. Less than a segment, so no window update is sent.`;

/** The state of the connection, and the time to the next probe if nothing else is due. */
export function status(c: Connection): { text: string; wait: string } {
  const wait = c.nextProbe === null ? "" : probeIn(c.nextProbe - c.now);
  const under = c.onTheWay;
  const told = under.some((p) => p.from === "receiver" && p.window > 0);
  if (under.some((p) => p.kind === "data")) return { text: "Data is on its way.", wait: "" };
  if (told) return { text: `${bytes(c.free)} free, and the new window is on its way.`, wait: "" };
  if (!c.free) return { text: "The buffer is full.", wait };
  if (c.offered) return { text: unheard(c.free), wait };
  if (c.free < MSS) return { text: tooLittle(c.free), wait };
  return { text: `${bytes(c.free)} free.`, wait };
}

/** Segments that arrived in the time on view. */
export function tally(c: Connection): string {
  const seen = c.packets.filter((p) => p.kind === "data" && p.due <= c.now && p.due > c.now - SPAN);
  if (!seen.length) return "No data arrived in these 10 seconds.";
  return arrived(seen.length, seen.reduce((a, p) => a + p.len, 0));
}

function arrived(n: number, data: number): string {
  const rate = (data * 8) / SPAN / 1000; // Mbit/s
  return `Arrived in these 10 seconds: ${n} segment${n > 1 ? "s" : ""}, ${n > 1 ? "on average " : ""}${bytes(Math.round(data / n))} of data and ${HEADER} of headers. That is ${rate < 0.01 ? "less than 0.01" : rate.toFixed(2)} Mbit/s on a ${(BYTES_PER_MS * 8) / 1000} Mbit/s link.`;
}

/** The longest messages. They keep the room under the drawing, so that the text below stays where it is. */
export const LONGEST = {
  status: [unheard(ROOM), tooLittle(MSS - 1)].map((text) => `${text} ${probeIn(120_000)}`),
  tally: [arrived(12, 12_400), arrived(216, 216 * MSS)],
};
const room = ([a, b]: string[]): string => `data-a="${a}" data-b="${b}"`;

export function render(): string {
  const c = opening();
  const s = status(c);
  return `<p class="fc-label"><b class="fc-orange">Server</b>, last window received: <output name="heard">${bytes(c.lastHeard)}</output></p>
<div class="fc-plot"><svg viewBox="0 0 1000 ${HEIGHT + 10}" preserveAspectRatio="none" aria-hidden="true" data-part="chart">${chart(c)}</svg><div data-part="marks" aria-hidden="true">${marks(c)}</div></div>
<p class="fc-label fc-below"><b class="fc-blue">Receiver</b>, free buffer space: <output name="room">${bytes(c.free)}</output></p>
<p class="fc-legend" aria-hidden="true"><span class="fc-l-data">data</span><span class="fc-l-ack">acknowledgement, with the window</span><span class="fc-l-probe">window probe</span><span class="fc-l-unread">unread data</span><span class="fc-l-call">call to recv</span></p>
<div class="fc-keys"><button type="button" name="all" disabled>recv(65536)</button><button type="button" name="sip" disabled>recv(200)</button>
<span class="fc-options"><label><input type="checkbox" name="lose" disabled> lose the next window update</label><label><input type="checkbox" name="eager" disabled> advertise every free byte</label></span></div>
<p class="fc-status fc-steady" ${room(LONGEST.status)}><span><span data-part="text" aria-live="polite">${s.text}</span> <span data-part="wait">${s.wait}</span></span></p>
<p class="fc-tally fc-steady" ${room(LONGEST.tally)}><span data-part="tally">${tally(c)}</span></p>`;
}
