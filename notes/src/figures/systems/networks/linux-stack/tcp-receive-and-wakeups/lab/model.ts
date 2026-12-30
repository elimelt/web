// One TCP socket, one epoll instance, one thread: what Linux 6.18 does with a
// row of moves. The rules are those of ep_poll_callback, ep_send_events and
// ep_modify in fs/eventpoll.c and tcp_poll in net/ipv4/tcp.c. No DOM in here:
// model.test.ts replays 1,200 orders recorded from real sockets.

export type Mode = "level" | "edge" | "oneshot";
/** a: 3000 bytes arrive, f: the peer closes its side, w: epoll_wait, r: read(2000), d: read until EAGAIN or 0, m: EPOLL_CTL_MOD */
export type Move = "a" | "f" | "w" | "r" | "d" | "m";

export const ARRIVAL = 3000;
export const READ = 2000;

export interface State {
  mode: Mode;
  /** Bytes in the receive queue. */
  queue: number;
  /** The peer has closed its side: a read of an empty queue returns 0. */
  closed: boolean;
  /** The socket is on the epoll instance's ready list. */
  listed: boolean;
  /** One-shot: a report has switched the registration off. */
  off: boolean;
  /** The thread sleeps in epoll_wait. */
  asleep: boolean;
  /** The program has read a 0. */
  sawEnd: boolean;
}

export interface Step {
  move: Move;
  /** What the call returned. "z": it sleeps. "x": the thread was asleep and never got here. For an arrival, "in" if it ended the sleep. */
  result: string;
  /** The socket was put on the list and taken off again within this one move, by the epoll_wait it woke. */
  through: boolean;
  after: State;
}

export const start = (mode: Mode): State => ({ mode, queue: 0, closed: false, listed: false, off: false, asleep: false, sawEnd: false });

/** tcp_poll: what the socket itself says when it is asked. */
export const readable = (s: State): boolean => s.queue > 0 || s.closed;

/** What epoll_wait does with the list: true if it has something to report. */
function harvest(s: State): boolean {
  if (!s.listed) return false;
  s.listed = false;
  if (s.off || !readable(s)) return false;
  if (s.mode === "oneshot") s.off = true;
  else if (s.mode === "level") s.listed = true;
  return true;
}

const reported = (s: State) => (s.closed ? "in+hup" : "in");

export function step(before: State, move: Move): Step {
  const s = { ...before };
  let result = "-";
  let through = false;
  if (move === "a" || move === "f") {
    if (move === "a") s.queue += ARRIVAL;
    else s.closed = true;
    if (!s.off) s.listed = true;
    if (s.asleep && harvest(s)) {
      s.asleep = false;
      result = reported(s);
      through = !s.listed;
    }
  } else if (s.asleep) {
    result = "x";
  } else if (move === "w") {
    if (harvest(s)) result = reported(s);
    else {
      s.asleep = true;
      result = "z";
    }
  } else if (move === "r") {
    if (s.queue) {
      const n = Math.min(READ, s.queue);
      s.queue -= n;
      result = String(n);
    } else if (s.closed) {
      s.sawEnd = true;
      result = "0";
    } else result = "EAGAIN";
  } else if (move === "d") {
    result = `${s.queue}+${s.closed ? "0" : "EAGAIN"}`;
    s.queue = 0;
    s.sawEnd ||= s.closed;
  } else {
    s.off = false;
    if (readable(s)) s.listed = true;
  }
  return { move, result, through, after: s };
}

export function play(mode: Mode, moves: string): Step[] {
  const steps: Step[] = [];
  let s = start(mode);
  for (const m of moves) {
    const next = step(s, m as Move);
    steps.push(next);
    s = next.after;
  }
  return steps;
}

/** The thread sleeps although the socket has something to say, and the socket isn't on the list. */
export const hung = (s: State): boolean => s.asleep && !s.listed && (s.queue > 0 || (s.closed && !s.sawEnd));
