// Markup for the ring and the wire behind it. The ring's 256 slots are drawn
// at the moment the small packet has got in; the strip below shows what the
// wire carries in the half millisecond after that packet asked to be sent.

import { FRAME, RATES, REPORTS, SLOTS, START, STEPS, WINDOW, result, stepOf, type Result, type State } from "./model.ts";

const f = (x: number): string => x.toFixed(1);
const C = 150; // centre of the ring's drawing, 300 by 300
const R = { in: 104, out: 132, spoke: 143 };

/** A wedge over the slots from a to b, clockwise from the top. */
function wedge(a: number, b: number, inner: number, outer: number): string {
  const at = (slot: number, r: number): string => {
    const t = (2 * Math.PI * slot) / SLOTS;
    return `${f(C + r * Math.sin(t))} ${f(C - r * Math.cos(t))}`;
  };
  const big = b - a > SLOTS / 2 ? 1 : 0;
  return `M${at(a, inner)}L${at(a, outer)}A${outer} ${outer} 0 ${big} 1 ${at(b, outer)}L${at(b, inner)}A${inner} ${inner} 0 ${big} 0 ${at(a, inner)}Z`;
}

const slots = (from: number, to: number): string => {
  let d = "";
  for (let i = from; i < to; i++) d += wedge(i + 0.12, i + 0.88, R.in, R.out);
  return d;
};
const EMPTY = slots(0, SLOTS);

export const time = (ns: number): string => {
  const us = ns / 1e3;
  return us < 99.5 ? `${us.toFixed(0)} µs` : us < 999.5 ? `${(us / 10).toFixed(0)}0 µs` : us < 9950 ? `${(us / 1e3).toFixed(1)} ms` : `${(us / 1e3).toFixed(0)} ms`;
};
export const kb = (bytes: number): string => (bytes < 9950 ? `${Number((bytes / 1e3).toFixed(1))} KB` : `${(bytes / 1e3).toFixed(0)} KB`);
export const rate = (r: number): string => (r < 1 ? `${r * 1e3} Mbit/s` : `${r} Gbit/s`);
const percent = (x: number): string => (x < 0.005 ? "0%" : `${Math.round(x * 100)}%`);

const path = (name: string, d: string): string => (d ? `<path class="${name}" d="${d}"/>` : "");

export function ringSvg(r: Result): string {
  const { ahead } = r;
  const mid = ((ahead + 0.5) * 2 * Math.PI) / SLOTS;
  const out = (rad: number): [number, number] => [C + rad * Math.sin(mid), C - rad * Math.cos(mid)];
  const [x1, y1] = out(R.in - 6);
  const [x2, y2] = out(R.spoke);
  return `${path("wr-held", slots(0, ahead))}<path class="wr-small" d="M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}"/><circle class="wr-dot" cx="${f(x2)}" cy="${f(y2)}" r="4.5"/>`;
}

/** The middle of the ring: how long the small packet needs, and how much of that is over before it is in the ring. */
export function centreSvg(r: Result): string {
  return `<text class="wr-big" x="${C}" y="152">${time(r.wait)}</text><text x="${C}" y="174">until the packet is out</text><text class="wr-less" x="${C}" y="199">${time(r.above)} of it in the qdisc</text>`;
}

const W = 1000;
const across = (ns: number): number => (Math.min(WINDOW, Math.max(0, ns)) / WINDOW) * W;

export function wireSvg(r: Result): string {
  // Frames that touch are drawn as one bar, with hairlines where there is room.
  let d = "";
  let cuts = "";
  let run: [number, number] | null = null;
  const flush = (): void => {
    if (run) d += `M${f(across(run[0]))} 0H${f(across(run[1]))}V24H${f(across(run[0]))}Z`;
  };
  for (const frame of r.frames) {
    if (run && frame.start - run[1] < 1) {
      if (across(frame.end) - across(frame.start) > 8) cuts += `M${f(across(frame.start))} 0V24`;
      run[1] = frame.end;
    } else {
      flush();
      run = [frame.start, frame.end];
    }
  }
  flush();
  const left = r.wait > WINDOW ? W : across(r.wait);
  const mine = `<path class="wr-above" d="M0 29H${f(across(r.above))}V36H0Z"/>${path("wr-inside", left > across(r.above) ? `M${f(across(r.above))} 29H${f(left)}V36H${f(across(r.above))}Z` : "")}`;
  return `<path class="wr-gaps" d="M0 0H${W}V24H0Z"/>${path("wr-frames", d)}${path("wr-cuts", cuts)}${r.wait > WINDOW ? "" : `<path class="wr-mine" d="M${f(across(r.wait))} -5V36"/>`}${mine}`;
}

/** The words over the small packet's mark on the wire: moved back by the share of their width at which they start, they stay inside. */
export const flagStyle = (r: Result): string => {
  const at = `${f((across(r.wait) / W) * 100)}%`;
  return `left:${at};transform:translateX(-${at})`;
};

export function markHtml(r: Result): string {
  return r.wait > WINDOW ? `small packet leaves at ${time(r.wait)} <span aria-hidden="true">→</span>` : `small packet`;
}

const list = (r: Result): string => {
  const all = r.path.map((p) => kb(p.limit));
  return all.length > 5 ? `${all.slice(0, 3).join(", ")} … ${all.at(-1)}` : all.join(", ");
};

export function saysHtml(s: State, r: Result): string {
  const idle = r.idle >= 0.005 ? `The link is idle for <b>${percent(r.idle)}</b> of the time.` : "The link is never idle.";
  if (s.limit !== "linux") return idle;
  const beyond = r.limit > SLOTS * FRAME ? " (more than the slots hold)" : "";
  const end = r.path.at(-1);
  if (!s.from) return `BQL started at 0 and set the limit to ${list(r)}${beyond} within ${time(end!.at)}. ${idle}`;
  if (!end) return `BQL kept the limit at ${kb(r.began)}. ${idle}`;
  const how = end.at < 1e8 ? `within ${time(end.at)}` : "over a second or two";
  return `BQL changed the limit from ${kb(r.began)} to ${kb(r.limit)}${beyond} ${how}. ${idle}`;
}

/** The slider's value in words, with what it leads to. */
export const speak = (s: State, r: Result): string => `${limitText(s, r)}: the small packet is out after ${time(r.wait)}, the link idle for ${percent(r.idle)} of the time`;

export const limitText = (s: State, r: Result): string => (s.limit === "ring" ? "no limit but the 256 slots" : kb(r.limit));

const choice = <T extends number>(name: string, label: string, all: T[], now: T, words: (v: T) => string): string =>
  `<label>${label} <select name="${name}" disabled>${all.map((v) => `<option value="${v}"${v === now ? " selected" : ""}>${words(v)}</option>`).join("")}</select></label>`;

export function render(s: State = START): string {
  const r = result(s);
  const ticks = [0, 100, 200, 300, 400, 500].map((us) => `<span style="left:${us / 5}%">${us}${us === 500 ? " µs" : ""}</span>`).join("");
  return `<div class="wr-top"><div class="wr-ring"><svg viewBox="0 0 300 300" role="img" aria-label="The ring's 256 slots, clockwise from the next frame that the card will take">
<path class="wr-empty" d="${EMPTY}"/><g data-part="ring">${ringSvg(r)}</g><path class="wr-hand" d="M150 49l-5.5 9.5h11Z"/><text class="wr-less" x="150" y="73">next to leave</text><g data-part="centre">${centreSvg(r)}</g></svg></div>
<div class="wr-set">
<p class="wr-limit"><label for="wr-limit">Bytes allowed in the ring</label> <output data-part="amount">${limitText(s, r)}</output></p>
<input id="wr-limit" name="limit" type="range" min="0" max="${STEPS}" step="1" value="${s.limit === "ring" ? STEPS : stepOf(r.limit)}" aria-valuetext="${speak(s, r)}" disabled>
<p class="wr-ends" aria-hidden="true"><span>one frame</span><span>256 frames</span></p>
<p><button type="button" name="linux" aria-pressed="false" disabled>Use byte queue limits (BQL)</button></p>
<p class="wr-kinds">${choice("rate", "Link", RATES, s.rate, rate)} ${choice("report", "Completion after", REPORTS, s.report, (v) => `${v / 1e3} µs`)}</p>
<p class="wr-says"><span data-part="says" aria-live="polite">${saysHtml(s, r)}</span></p>
</div></div>
<div class="wr-wire"><p class="wr-flag"><span data-part="flag" style="${flagStyle(r)}"${r.wait > WINDOW ? ' class="wr-off"' : ""}>${markHtml(r)}</span></p>
<svg viewBox="0 0 ${W} 36" preserveAspectRatio="none" role="img" aria-label="The link in the 500 microseconds after the small packet is queued: frames, and gaps where it is idle" data-part="wire">${wireSvg(r)}</svg>
<p class="wr-axis" aria-hidden="true">${ticks}</p><p class="wr-key"><span class="wr-name">The link after the small packet is queued:</span> <span><i class="wr-b"></i> bulk frames</span> <span><i class="wr-i"></i> idle</span></p><p class="wr-key"><span>Small packet:</span> <span><i class="wr-a"></i> in the qdisc</span> <span><i class="wr-r"></i> in the ring</span></p></div>`;
}
