// Three servers that keep writing to each other, for 80 ms, with hybrid clocks.
// A simulation with made-up timing: only the clocks' errors matter here.

import { stamp, type Event, type Line } from "../log/model.ts";

export const SPAN = 80;
/** Errors of the two clocks that stay put, in ms. The middle one is the reader's. */
export const API = 0;
export const STORE = -5;

function schedule(): Event[] {
  let s = 11;
  const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const events: Event[] = [];
  const free = (server: number, t: number) => t <= SPAN && !events.some((e) => e.server === server && e.t === t);
  for (let i = 0; i < 30; i++) {
    const [server, t, delay] = [i % 3, Math.floor(r() * (SPAN - 6)), 2 + Math.floor(r() * 4)];
    const to = (server + 1 + Math.floor(r() * 2)) % 3;
    if (!free(server, t) || !free(to, t + delay)) continue;
    events.push({ id: `s${i}`, server, t, text: "" }, { id: `r${i}`, server: to, t: t + delay, text: "", from: `s${i}` });
  }
  return events.sort((a, b) => a.t - b.t || a.server - b.server);
}

export const EVENTS = schedule();

export const run = (error: number): Line[] => stamp(EVENTS, [API, error, STORE]);

/** How far a line's hybrid time is ahead of true time, in ms. */
export const lead = (l: Line): number => l.hybrid.l - 100 - l.t;
