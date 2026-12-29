// The two ends of a sliding-window link with the reader as the link between
// them, and a breadth-first search for the shortest way to make them deliver
// wrong data. Written apart from window_arq.py and search.py, which the test
// compares it with.

export const TEXT = [..."PAYMENTS"];
export const FLIGHT = 8;

export interface Config {
  /** How many different numbers a frame can carry. 1 is the same as none. */
  numbers: number;
  send: number;
  receive: number;
  /** false: an ACK carries no number, so the sender takes it for its oldest frame. */
  ackNumbers: boolean;
  /** true: a message may be held back while others overtake it. */
  overtake: boolean;
}

export const config = (numbers: number, send = 1, receive = 1, more: Partial<Config> = {}): Config => ({ numbers, send, receive, ackNumbers: true, overtake: false, ...more });

export type Move = "frame" | "lose frame" | "hold frame" | "ack" | "lose ack" | "hold ack" | "timer";

export type Break =
  /** The receiver put frame `got` in the place of frame `place`. */
  | { how: "took"; got: number; place: number }
  /** The sender took the ACK `ack` for its frame `to`, so it won't repeat `lost`, and no copy is left. */
  | { how: "forgot"; lost: number; to: number; ack: number };

/** Places count frames from 0. An ACK is the place of the last frame it covers, -1 for none. */
export interface State {
  base: number;
  next: number;
  expected: number;
  held: number[];
  frames: number[];
  acks: number[];
  /** The last ACK the sender took for more than had arrived. */
  misread: { ack: number; to: number } | null;
  broken: Break | null;
}

export const number = (place: number, c: Config): number => ((place % c.numbers) + c.numbers) % c.numbers;

function sendNew(s: State, c: Config): void {
  const end = Math.min(s.base + c.send, TEXT.length);
  while (s.next < end) s.frames.push(s.next++);
}

export function start(c: Config): State {
  const s: State = { base: 0, next: 0, expected: 0, held: [], frames: [], acks: [], misread: null, broken: null };
  sendNew(s, c);
  return s;
}

/** Frames a timeout sends again: all of them if the receiver keeps nothing early, or the oldest. */
export const again = (s: State, c: Config): number => (c.receive === 1 ? s.next - s.base : Math.min(1, s.next - s.base));

export function moves(s: State, c: Config, flight = FLIGHT): Move[] {
  if (s.broken) return [];
  const out: Move[] = [];
  if (s.frames.length && s.acks.length < flight) out.push("frame");
  if (s.acks.length) out.push("ack");
  if (again(s, c) && s.frames.length + again(s, c) <= flight) out.push("timer");
  if (s.frames.length) out.push("lose frame");
  if (s.acks.length) out.push("lose ack");
  if (c.overtake && s.frames.length > 1) out.push("hold frame");
  if (c.overtake && s.acks.length > 1) out.push("hold ack");
  return out;
}

export function play(from: State, move: Move, c: Config): State {
  const s: State = { ...from, held: [...from.held], frames: [...from.frames], acks: [...from.acks] };
  if (move === "timer") {
    for (let i = 0, n = again(s, c); i < n; i++) s.frames.push(s.base + i);
  } else if (move === "lose frame") {
    s.frames.shift();
  } else if (move === "lose ack") {
    s.acks.shift();
  } else if (move === "hold frame") {
    s.frames.push(s.frames.shift()!);
  } else if (move === "hold ack") {
    s.acks.push(s.acks.shift()!);
  } else if (move === "frame") {
    const got = s.frames.shift()!;
    for (let place = s.expected; place < s.expected + c.receive; place++) {
      if (number(place, c) !== number(got, c)) continue;
      if (place !== got) s.broken = { how: "took", got, place };
      else if (!s.held.includes(place)) s.held.push(place);
      break;
    }
    if (s.broken) return s;
    while (s.held.includes(s.expected)) {
      s.held.splice(s.held.indexOf(s.expected), 1);
      s.expected++;
    }
    s.held.sort((a, b) => a - b);
    s.acks.push(s.expected - 1);
  } else {
    const ack = s.acks.shift()!;
    if (!c.ackNumbers) {
      if (s.base < s.next) s.base++;
    } else {
      for (let place = s.base; place < s.next; place++) {
        if (number(place, c) === number(ack, c)) {
          s.base = place + 1;
          break;
        }
      }
    }
    if (s.base - 1 > ack && s.base > s.expected && s.base > from.base) s.misread = { ack, to: s.base - 1 };
  }
  for (let place = s.expected; place < s.base; place++) {
    if (s.held.includes(place) || s.frames.includes(place)) continue;
    s.broken = { how: "forgot", lost: place, ...s.misread! };
    return s;
  }
  sendNew(s, c);
  return s;
}

const key = (s: State): string => `${s.base},${s.next},${s.expected}|${s.held}|${s.frames}|${s.acks}`;

/** The shortest list of moves from this state to wrong data; null if there is none. */
export function attack(from: State, c: Config, flight = Math.max(c.send, 4) + 1): { path: Move[] | null; states: number } {
  if (from.broken) return { path: [], states: 1 };
  const seen = new Set([key(from)]);
  const queue: { s: State; back: number; move: Move | null }[] = [{ s: from, back: -1, move: null }];
  for (let i = 0; i < queue.length; i++) {
    for (const move of moves(queue[i].s, c, flight)) {
      const s = play(queue[i].s, move, c);
      if (s.broken) {
        const path = [move];
        for (let at = i; at > 0; at = queue[at].back) path.push(queue[at].move!);
        return { path: path.reverse(), states: seen.size };
      }
      const k = key(s);
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push({ s, back: i, move });
    }
  }
  return { path: null, states: seen.size };
}

/** What the application has read so far, by place; a wrong frame stands where it was taken. */
export function reading(s: State): { place: number; frame: number; held: boolean }[] {
  const out = Array.from({ length: s.expected }, (_, i) => ({ place: i, frame: i, held: false }));
  for (const h of s.held) out.push({ place: h, frame: h, held: true });
  if (s.broken?.how === "took") out.push({ place: s.broken.place, frame: s.broken.got, held: s.broken.place !== s.expected });
  return out;
}
