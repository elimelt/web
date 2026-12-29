// Two cores, time running down. Bands are permissions as in the lanes figure;
// slanted lines are messages.

import { SLOWEST, play } from "./model.ts";

export const OPENING = { travel: 6, waits: false };

const X0 = 128;
const X1 = 262;
const TOP = 34;
const UNIT = 15;
const END = play(SLOWEST, true).readsData + 1;
const W = 390;
const H = TOP + END * UNIT + 6;
const y = (t: number): number => TOP + t * UNIT;

const line = (a: [number, number], b: [number, number], cls: string): string => `<line x1="${a[0]}" y1="${y(a[1])}" x2="${b[0]}" y2="${y(b[1])}" class="${cls}"/>`;
/** A message: its line, and a head where it arrives. */
const message = (a: [number, number], b: [number, number], cls: string): string => {
  const [x, yy] = [b[0], y(b[1])];
  const tilt = (Math.atan2(yy - y(a[1]), x - a[0]) * 180) / Math.PI;
  return `${line(a, b, cls)}<path d="M0 0L-9 -4L-9 4Z" transform="translate(${x} ${yy}) rotate(${tilt.toFixed(1)})" class="lt-tip ${cls}"/>`;
};
const left = (t: number, text: string, cls = ""): string => `<text x="${X0 - 14}" y="${y(t) + 4}" text-anchor="end" class="${cls}">${text}</text>`;
const right = (t: number, text: string, cls = ""): string => `<text x="${X1 + 14}" y="${y(t) + 4}" class="${cls}">${text}</text>`;
const along = (a: [number, number], b: [number, number], at: number, text: string, cls = ""): string => {
  const x = a[0] + (b[0] - a[0]) * at;
  const yy = y(a[1] + (b[1] - a[1]) * at);
  const tilt = (Math.atan2(y(b[1]) - y(a[1]), b[0] - a[0]) * 180) / Math.PI;
  const turn = Math.abs(tilt) > 90 ? tilt + 180 : tilt;
  return `<text x="${x}" y="${yy + 14}" text-anchor="middle" transform="rotate(${turn.toFixed(1)} ${x} ${yy})" class="lt-on ${cls}">${text}</text>`;
};

export function drawing(travel: number, waits: boolean): string {
  const r = play(travel, waits);
  const stale = r.got === 0;
  const inv: [[number, number], [number, number]] = [[X0, r.sent], [X1, r.lands]];
  const flag: [[number, number], [number, number]] = [[X0, r.writesFlag], [X1, r.readsFlag]];
  const parts = [
    `<text x="${X0}" y="16" text-anchor="middle" class="lt-head">core 0</text><text x="${X1}" y="16" text-anchor="middle" class="lt-head">core 1</text>`,
    line([X0, 0], [X0, END], "lt-life"),
    line([X1, 0], [X1, END], "lt-life"),
    // permissions for data: core 1 reads its old copy until the message lands; core 0 writes from the moment it does
    `<rect x="${X1 - 2}" y="${y(0)}" width="4" height="${y(r.lands) - y(0)}" class="lt-read"/>`,
    `<rect x="${X0 - 7}" y="${y(r.writesData)}" width="14" height="${(r.got ? y(r.loadsData + 2) : y(END)) - y(r.writesData)}" class="lt-write"/>`,
    message(...inv, "lt-inv"),
    along(...inv, 0.6, "drop data", "lt-red"),
    message(...flag, "lt-msg"),
    left(r.writesData - (waits ? 0.35 : 0.3), "data = 1"),
    left(r.writesFlag + (waits ? 0.35 : 0.3), "flag = 1"),
    right(0, "has data = 0", "lt-soft"),
    right(r.readsFlag - 0.25, "sees flag = 1"),
  ];
  // Core 1 fetched the new value: from then on both may only read.
  if (!stale) {
    const both = (x: number, from: number): string => `<rect x="${x - 2}" y="${y(from)}" width="4" height="${y(END) - y(from)}" class="lt-read"/>`;
    parts.push(both(X0, r.loadsData + 2), both(X1, r.readsData));
  }
  if (r.acked !== null) {
    const ack: [[number, number], [number, number]] = [[X1, r.lands], [X0, r.acked]];
    parts.push(message(...ack, "lt-inv lt-dash"), along(...ack, 0.5, "ack", "lt-red"));
  }
  if (stale) parts.push(right(r.loadsData + 0.4, "reads data = 0", "lt-red lt-strong"), right(Math.max(r.lands, r.loadsData + 1.55), "copy gone", "lt-soft"));
  else {
    parts.push(message([X1, r.loadsData], [X0, r.loadsData + 2], "lt-msg"), message([X0, r.loadsData + 2], [X1, r.readsData], "lt-msg"), right(r.readsData, "reads data = 1", "lt-strong"));
    if (Math.abs(r.lands - r.readsFlag) >= 1) parts.push(right(r.lands, "copy gone", "lt-soft"));
  }
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label(travel, waits)}">${parts.join("")}</svg>`;
}

const label = (travel: number, waits: boolean): string => `Core 0 writes data and then flag${waits ? ", waiting for the ack in between" : " without waiting for an ack"}. ${play(travel, waits).got ? "Core 1 sees the flag and reads the new data." : "Core 1 sees the flag and then reads the old data."}`;

export function verdict(travel: number, waits: boolean): string {
  if (play(travel, waits).got === 0) return `<b class="lt-bad">New flag, old data.</b> Core 1 read its own copy before the message to drop it had arrived.`;
  return waits
    ? `<b>New flag, new data.</b> The slower the message, the later the flag.`
    : `<b>New flag, new data.</b> The message was fast enough this time.`;
}

export function render(): string {
  const { travel, waits } = OPENING;
  return `<div data-part="draw" class="lt-draw">${drawing(travel, waits)}</div>
<div class="lt-side"><p data-part="say" class="lt-say" aria-live="polite">${verdict(travel, waits)}</p>
<label class="lt-slide"><span>The message to drop <code>data</code> takes</span><input type="range" name="travel" min="1" max="${SLOWEST}" value="${travel}" disabled><span class="lt-ends"><span>less time</span><span>more</span></span></label>
<label class="lt-check"><input type="checkbox" name="waits" disabled> Core 0 waits for the ack</label></div>`;
}
