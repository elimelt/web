// Slotted random access. A station arrives with one frame, tries until it gets
// through, and leaves. In each slot a rule decides who sends: one sender
// delivers, two or more collide. No DOM here, so tests and render.ts share it.

export const SLOTS = 240;
export const RATE = 0.15;
export const WAKE = { slot: 60, stations: 30 };
/** The chance the first picture uses, as one in so many. */
export const FIXED = 8;
/** A run played live starts here: before it hardly anything happens. */
export const LIVE_FROM = 45;
/** The reader's settings: a station sends one time in this many. */
export const ODDS = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60];

/** What a slot sounds like: silence, one frame, or a collision. */
export type Sound = 0 | 1 | 2;
export type Rule = "fixed" | "you" | "estimate" | "backoff" | "told";

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** New stations in each slot: one with chance RATE, and the crowd that wakes at once. */
export function arrivals(seed: number, slots = SLOTS): number[] {
  const rand = mulberry32(seed);
  return Array.from({ length: slots }, (_, s) => (rand() < RATE ? 1 : 0) + (s === WAKE.slot ? WAKE.stations : 0));
}

interface Station {
  tries: number;
  wait: number;
}

/** What the listeners add to their count after a slot: collision, or anything else. */
// 1/e + 1/(e - 2) and 1/e - 1, rounded as in the note's listing.
export const UP = 1.76;
export const DOWN = -0.63;

export class Channel {
  stations: Station[] = [];
  sounds: Sound[] = [];
  /** Stations waiting at the start of each slot, arrivals of that slot included. */
  waiting: number[] = [];
  delivered = 0;
  arrived = 0;
  /** The listeners' common count of who is waiting (Rivest 1987). */
  count = 1;
  private coming: number[];
  private rand: () => number;

  constructor(seed: number, slots = SLOTS) {
    this.coming = arrivals(seed, slots);
    this.rand = mulberry32(seed + 1_000_003);
  }

  get done(): boolean {
    return this.sounds.length === this.coming.length;
  }

  /** Plays one slot; odds is the reader's or the fixed "one in so many". */
  step(rule: Rule, odds = FIXED): Sound {
    const fresh = this.coming[this.sounds.length];
    for (let i = 0; i < fresh; i++) this.stations.push({ tries: 0, wait: 0 });
    this.arrived += fresh;
    this.waiting.push(this.stations.length);
    const chance = Math.min(1, 1 / (rule === "estimate" ? this.count : rule === "told" ? this.stations.length : odds));
    const senders: number[] = [];
    this.stations.forEach((s, i) => {
      if (rule === "backoff" ? s.wait-- === 0 : this.rand() < chance) senders.push(i);
    });
    const sound = Math.min(2, senders.length) as Sound;
    if (sound === 1) {
      this.stations.splice(senders[0], 1);
      this.delivered++;
    } else if (rule === "backoff") {
      for (const i of senders) {
        const s = this.stations[i];
        s.tries++;
        s.wait = Math.floor(this.rand() * 2 ** Math.min(s.tries, 10));
      }
    }
    this.count = Math.max(1, this.count + (sound === 2 ? UP : DOWN));
    this.sounds.push(sound);
    return sound;
  }
}

export function play(rule: Rule, seed: number, odds = FIXED, slots = SLOTS): Channel {
  const c = new Channel(seed, slots);
  while (!c.done) c.step(rule, odds);
  return c;
}
