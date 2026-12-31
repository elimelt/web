// Two senders, microsecond by microsecond, on 802.11a's clock: what each puts on
// the air, what each receiver gets, and who is kept quiet by what they heard.
// A has a frame for B at time 0. C's is ready when the reader says.

export type Who = "A" | "B" | "C" | "D";
export type Kind = "RTS" | "CTS" | "frame" | "ACK";
export type Scene = "hidden" | "exposed";

export const SIFS = 16;
export const DIFS = 34;
export const SLOT = 9;
/** Lengths on the air: 1,500 bytes at 54 Mb/s, the short frames at 24 Mb/s (dcf.py works them out). */
export const LONG: Record<Kind, number> = { RTS: 28, CTS: 28, frame: 248, ACK: 28 };
/** A sender that hears no answer begin within this time gives up. */
export const TIMEOUT = SIFS + SLOT + 20;

export const FROM = -60;
export const TO = 500;
export const READY = { min: -60, max: 340 };

export interface Rules {
  scene: Scene;
  /** RTS and CTS come before the frame. */
  ask: boolean;
  /** Neither sender listens before it sends. */
  deaf: boolean;
}

export interface Sent {
  by: Who;
  to: Who;
  kind: Kind;
  start: number;
  end: number;
  /** Overlap at its receiver, as [from, to]; empty if it arrived whole. */
  hurt: [number, number] | null;
}

export interface Wait {
  who: "A" | "C";
  from: number;
  to: number;
}

export interface Story {
  sent: Sent[];
  waits: Wait[];
  /** Who heard back that their frame arrived, and which receivers got one. */
  told: ("A" | "C")[];
  got: ("A" | "C")[];
}

const HEARS: Record<Scene, string[]> = { hidden: ["AB", "BC"], exposed: ["AB", "AC", "CD"] };
export const hears = (scene: Scene, a: Who, b: Who): boolean => HEARS[scene].some((p) => p === a + b || p === b + a);

/** After a lost RTS, the slots each lets pass before it asks again; drawn once, for the drawing. */
const DRAW = { A: 12, C: 5 };

interface Sender {
  who: "A" | "C";
  to: Who;
  /** When it wants the channel, or null when it has nothing to ask for. */
  want: number | null;
  since: number | null;
  nav: number;
  expect: { kind: Kind; by: number } | null;
}

export function play({ scene, ask, deaf }: Rules, ready: number): Story {
  const sent: Sent[] = [];
  const waits: Wait[] = [];
  const told: ("A" | "C")[] = [];
  const got: ("A" | "C")[] = [];
  const planned: { at: number; by: Who; to: Who; kind: Kind }[] = [];
  const senders: Sender[] = [
    { who: "A", to: "B", want: 0, since: null, nav: -Infinity, expect: null },
    { who: "C", to: scene === "hidden" ? "B" : "D", want: ready, since: null, nav: -Infinity, expect: null },
  ];
  const rest = { RTS: 3 * SIFS + LONG.CTS + LONG.frame + LONG.ACK, CTS: 2 * SIFS + LONG.frame + LONG.ACK, frame: SIFS + LONG.ACK, ACK: 0 };
  const on = (t: number) => sent.filter((f) => f.start <= t && t < f.end);
  const busyUntil = new Map<Who, number>();

  for (let t = Math.min(FROM, ready); t < 1200; t++) {
    // What ended just now, and what its receiver and the others make of it.
    for (const f of sent.filter((g) => g.end === t)) {
      for (const s of senders) if (s.who !== f.by && s.who !== f.to && hears(scene, s.who, f.by) && clear(f, s.who)) s.nav = Math.max(s.nav, t + rest[f.kind]);
      const s = senders.find((x) => x.who === f.by);
      if (s) s.expect = { kind: f.kind === "RTS" ? "CTS" : "ACK", by: t + TIMEOUT };
      if (f.hurt) continue;
      if (f.kind === "RTS") planned.push({ at: t + SIFS, by: f.to, to: f.by, kind: "CTS" });
      if (f.kind === "frame") {
        got.push(f.by as "A");
        planned.push({ at: t + SIFS, by: f.to, to: f.by, kind: "ACK" });
      }
      const d = senders.find((x) => x.who === f.to);
      if (!d) continue;
      d.expect = null;
      if (f.kind === "CTS") planned.push({ at: t + SIFS, by: d.who, to: d.to, kind: "frame" });
      if (f.kind === "ACK") told.push(d.who);
    }
    // Nobody answered.
    for (const s of senders) {
      if (!s.expect || t < s.expect.by || on(t).some((f) => f.to === s.who)) continue;
      const lostRts = s.expect.kind === "CTS";
      s.expect = null;
      if (lostRts) Object.assign(s, { want: t + DRAW[s.who] * SLOT, since: null });
    }
    const starting = planned.filter((p) => p.at === t);
    for (const s of senders) {
      if (s.want === null || t < s.want) continue;
      const busy = on(t).some((f) => f.by === s.who || hears(scene, f.by, s.who));
      if (!deaf && (busy || t < s.nav)) {
        s.since ??= s.want;
        busyUntil.set(s.who, t + 1);
        continue;
      }
      if (s.since !== null && t < busyUntil.get(s.who)! + DIFS) continue;
      if (s.since !== null) waits.push({ who: s.who, from: s.since, to: t });
      starting.push({ at: t, by: s.who, to: s.to, kind: ask ? "RTS" : "frame" });
      s.want = null;
    }
    for (const p of starting) sent.push({ by: p.by, to: p.to, kind: p.kind, start: t, end: t + LONG[p.kind], hurt: null });
    for (const p of starting) {
      const f = sent.find((g) => g.start === t && g.by === p.by)!;
      for (const g of on(t)) {
        if (g === f) continue;
        for (const [x, y] of [[f, g], [g, f]]) if (y.by === x.to || hears(scene, y.by, x.to)) x.hurt = hull(x.hurt, [Math.max(x.start, y.start), Math.min(x.end, y.end)]);
      }
    }
  }
  return { sent, waits, told, got };

  function clear(f: Sent, who: Who): boolean {
    return !sent.some((g) => g !== f && g.start < f.end && f.start < g.end && (g.by === who || hears(scene, g.by, who)));
  }
}

const hull = (a: [number, number] | null, b: [number, number]): [number, number] => (a ? [Math.min(a[0], b[0]), Math.max(a[1], b[1])] : b);

/** Both first RTS ran into each other; what comes after is another try. */
export const crash = (s: Story): boolean => s.sent[0].kind === "RTS" && s.sent[0].hurt !== null && s.sent[1].kind === "RTS" && s.sent[1].hurt !== null;

/** In one or two sentences, what happened. */
export function tell(rules: Rules, ready: number): { good: boolean; text: string } {
  const s = play(rules, ready);
  const lost = (by: Who, kind: Kind) => s.sent.some((f) => f.by === by && f.kind === kind && f.hurt);
  const waited = s.waits.find((w) => w.from < 400);
  if (rules.scene === "exposed") {
    if (!waited && ready > LONG.frame) return { good: s.told.length === 2, text: s.told.length === 2 ? "A’s exchange is over before C starts." : "B has A’s frame, but its ACK is lost at A because C is sending. A will send the whole frame again." };
    if (!rules.deaf && !waited) return { good: true, text: "Both start in the same instant, so neither hears the other first. Both frames and both ACKs arrive." };
    if (!rules.deaf) return ready < 0 ? { good: true, text: "C is first. A hears it and waits until D’s ACK has ended." } : { good: true, text: "C hears A and waits until B’s ACK has ended, though its frame wouldn’t have reached B." };
    if (s.told.length === 2) return { good: true, text: "Both frames arrive, and so do both ACKs. They end at nearly the same moment." };
    const who = lost("B", "ACK") ? ["B", "A", "C"] : ["D", "C", "A"];
    return { good: false, text: `${who[0]} has ${who[1]}’s frame, but its ACK is lost at ${who[1]} because ${who[2]} is sending. ${who[1]} will send the whole frame again.` };
  }
  if (rules.ask) {
    if (crash(s)) return { good: true, text: "The two RTS overlap at B, and neither is answered. The overlap costs an RTS each and no frame." };
    if (lost("A", "frame")) return { good: false, text: "C was sending its own RTS when B sent the CTS to A, and missed it. C’s next RTS overlaps A’s frame, and the frame is lost." };
    if (lost("C", "frame")) return { good: false, text: "A was sending its own RTS when B sent the CTS to C, and missed it. A’s next RTS overlaps C’s frame, and the frame is lost." };
    return waited?.who === "A" ? { good: true, text: "C’s RTS is first. A hears B’s CTS and waits." } : { good: true, text: "C hears B’s CTS and waits until the ACK has ended." };
  }
  if (lost("A", "frame")) return { good: false, text: "C can’t hear A and sends. The two frames overlap at B, and both are lost." };
  if (lost("C", "frame")) return { good: false, text: "A’s frame arrives. C’s is lost, because it overlaps B’s own ACK." };
  return waited ? { good: true, text: "C hears B’s ACK and waits until it has ended." } : { good: true, text: "A’s exchange is over before C starts." };
}

/** The moments, as [from, to) in µs, at which C's frame may be ready and a whole frame then has to be sent again. */
export function costly(rules: Rules): [number, number][] {
  const out: [number, number][] = [];
  for (let t = READY.min; t < READY.max; t++) {
    if (tell(rules, t).good) continue;
    if (out.at(-1)?.[1] === t) out.at(-1)![1] = t + 1;
    else out.push([t, t + 1]);
  }
  return out;
}
