// The path as pipes: a pipe is as high as its link is fast, so a packet has
// the same area in each of them. Below it, the last 36 ms at two places.

import { D_FAST, D_SLOW, MS, Path, SLOW_TX, type Hop, type Packet } from "./model.ts";

export const START = 32 * MS; // the moment the page opens on
export const START_WINDOW = 6;
const SPAN = 36 * MS; // time shown in the strip
const THICK = 40; // height of a fast pipe
const THIN = THICK / 5;
const FLOOR = 126; // bottom of the pipes that carry data
const LANE = 144; // top of the pipes that carry acknowledgements
const EDGE = 5; // width of the bars that stand for the two machines
const EXIT = 12; // width of the second router
export const HEIGHT = LANE + THICK + 4;

export interface Size { width: number; router: number }
export const NARROW: Size = { width: 350, router: 62 };
export const WIDE: Size = { width: 656, router: 92 };

const f = (v: number): string => String(Math.round(v * 10) / 10);
const rect = (x: number, y: number, w: number, h: number, cls: string): string => `<rect class="${cls}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"/>`;

interface Pipe { x: number; length: number; delay: number; tall: boolean }

function layout(s: Size): { pipes: Pipe[]; perNs: number; r1: number; r2: number } {
  const perNs = (s.width - 2 * EDGE - s.router - EXIT) / (2 * D_FAST + D_SLOW);
  const a = D_FAST * perNs;
  const b = D_SLOW * perNs;
  const r1 = EDGE + a;
  const r2 = r1 + s.router + b;
  return {
    perNs,
    r1,
    r2,
    pipes: [
      { x: EDGE, length: a, delay: D_FAST, tall: true },
      { x: r1 + s.router, length: b, delay: D_SLOW, tall: false },
      { x: r2 + EXIT, length: a, delay: D_FAST, tall: true },
    ],
  };
}

const pipeY = (tall: boolean, top: number): number => (tall ? top : top + (THICK - THIN) / 2);

/** The stretch of a pipe that a hop covers now, measured from where it went in. */
function stretch(h: Hop | undefined, p: Pipe, now: number): [number, number] | null {
  if (!h || h.at >= now) return null;
  const front = Math.min(1, (now - h.at) / p.delay) * p.length;
  const back = Math.max(0, (now - h.at - h.tx) / p.delay) * p.length;
  return back < p.length ? [back, front] : null;
}

function moving(p: Packet, pipes: Pipe[], now: number): string {
  let out = "";
  p.data.forEach((h, i) => {
    const pipe = pipes[i];
    const s = stretch(h, pipe, now);
    if (!s) return;
    const tall = pipe.tall ? THICK : (THIN * SLOW_TX) / h.tx;
    const y = FLOOR - THICK + (THICK - tall) / 2;
    const gap = Math.min(1.5, (s[1] - s[0]) / 3);
    out += rect(pipe.x + s[0] + gap, y, s[1] - s[0] - gap, tall, "ac-data");
  });
  p.ack.forEach((h, i) => {
    const pipe = pipes[2 - i];
    const s = stretch(h, pipe, now);
    if (!s) return;
    const tall = pipe.tall ? THICK : (THIN * SLOW_TX) / p.data[1].tx;
    out += rect(pipe.x + pipe.length - s[1], LANE + (THICK - tall) / 2, Math.max(2, s[1] - s[0]), tall, "ac-ack");
  });
  return out;
}

export function scene(path: Path, s: Size): string {
  const { pipes, r1, r2, perNs } = layout(s);
  const thin = (THIN * SLOW_TX) / path.slowTx;
  let out = "";
  for (const top of [FLOOR - THICK, LANE]) {
    for (const p of pipes) {
      const h = p.tall ? THICK : thin;
      out += rect(p.x, top + (THICK - h) / 2, p.length, h, "ac-pipe");
    }
    out += rect(r1, top, s.router, THICK, "ac-router") + rect(r2, top, EXIT, THICK, "ac-router");
  }
  out += rect(0, FLOOR - THICK, EDGE, HEIGHT - FLOOR + THICK - 4, "ac-host") + rect(s.width - EDGE, FLOOR - THICK, EDGE, HEIGHT - FLOOR + THICK - 4, "ac-host");
  for (const p of path.packets) if (p.done > path.now) out += moving(p, pipes, path.now);
  // A waiting packet keeps its area: as wide as the router allows.
  const w = s.router - 6;
  const h = (SLOW_TX * perNs * THIN) / w;
  path.waiting().forEach((_, i) => {
    out += rect(r1 + 3, FLOOR - (i + 1) * h + 1, w, h - 1.5, "ac-wait");
  });
  path.held().forEach((_, i) => {
    out += rect(r1 + 5 + i * 4, LANE, 2, THICK, "ac-ack");
  });
  return out;
}

export const STRIP = 46;

/** Two rows over the last 36 ms, which end now at the right edge: what left the sender, and what the slow link sent. */
export function strip(path: Path, s: Size): string {
  const x = (t: number): number => ((t - path.now + SPAN) / SPAN) * s.width;
  let out = "";
  for (const p of path.packets) {
    for (const [i, y] of [[0, 0], [1, STRIP - 16]] as const) {
      const hop = p.data[i];
      if (!hop || hop.at >= path.now) continue;
      const a = Math.max(0, x(hop.at));
      const b = Math.min(s.width, x(hop.at + hop.tx));
      if (b > a) out += rect(a, y, Math.max(1, b - a - 0.8), 16, "ac-data");
    }
  }
  return out;
}

export interface Reading { busy: string; waiting: string; trip: string }

export function reading(path: Path): Reading {
  const busy = path.trip ? path.busy(path.now - path.trip) : 0;
  return {
    busy: `${Math.min(100, Math.round(busy * 100))}%`,
    waiting: String(path.waiting().length),
    trip: `${(path.trip / MS).toFixed(1)} ms`,
  };
}

export function opening(): Path {
  const p = new Path(START_WINDOW);
  p.advance(START);
  return p;
}

const svg = (cls: string, part: string, s: Size, h: number, body: string): string => `<svg class="${cls}" viewBox="0 0 ${s.width} ${h}" aria-hidden="true" data-part="${part}">${body}</svg>`;

export function render(): string {
  const p = opening();
  const r = reading(p);
  return `<div class="ac-path"><dl class="ac-read"><div><dt>slow link busy</dt><dd data-part="busy">${r.busy}</dd></div><div class="ac-w"><dt>waiting for it</dt><dd data-part="waiting">${r.waiting}</dd></div><div><dt>round trip</dt><dd data-part="trip">${r.trip}</dd></div></dl>
${svg("ac-narrow", "scene-n", NARROW, HEIGHT, scene(p, NARROW))}${svg("ac-wide", "scene-w", WIDE, HEIGHT, scene(p, WIDE))}
<p class="ac-ends" aria-hidden="true"><span>sender</span><span>slow link, <span data-part="rate">10</span> Mbit/s</span><span>receiver</span></p></div>
<div class="ac-past"><p>In the last 36 ms, packets left the sender</p>
${svg("ac-narrow", "strip-n", NARROW, STRIP, strip(p, NARROW))}${svg("ac-wide", "strip-w", WIDE, STRIP, strip(p, WIDE))}
<p>and crossed the slow link, <span data-part="slot">1.2</span> ms each</p></div>
<div class="ac-keys"><label class="ac-window">Window <input type="range" name="window" min="1" max="14" value="${START_WINDOW}" disabled> <output name="size">${START_WINDOW}</output></label>
<label><input type="checkbox" name="half" disabled> slow link at half its rate</label>
<button type="button" name="hold" disabled>Hold the ACKs for 6 ms</button>
<button type="button" name="play" class="ac-play" disabled>Pause</button></div>`;
}
