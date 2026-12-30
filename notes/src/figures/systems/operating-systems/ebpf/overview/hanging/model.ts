// Who holds what after an XDP loader has made a map, a program and an
// attachment. An object exists while something that exists refers to it. The
// test compares every state with what Linux did (overview-experiments/lifetime.jsonl).

export type Kind = "link" | "prog" | "map";
export type How = "link" | "netlink";

export interface State {
  /** Attached through a link object, or by a netlink message without one. */
  how: How;
  loader: boolean;
  pins: Kind[];
  /** The attachment was taken off by force. */
  off: boolean;
}

export interface Facts {
  held: Record<Kind, boolean>;
  /** The interface calls the program. */
  runs: boolean;
}

export type Action = "end" | "detach" | "with link" | "with netlink" | Kind;

export const KINDS: Kind[] = ["link", "prog", "map"];
/** counter.py run with "prog", or a loader that attached over netlink and pinned nothing. */
export const start = (how: How): State => ({ how, loader: true, pins: how === "link" ? ["prog"] : [], off: false });

/** The state the figure opens with: "counter.py prog" has exited, and only its program is pinned. */
export const opening = (): State => act(start("link"), "end");

export function facts({ how, loader, pins, off }: State): Facts {
  const own = (k: Kind) => loader || pins.includes(k);
  const link = how === "link" && own("link");
  const lo = how === "netlink" && !off; // only then does the interface hold the program itself
  const prog = own("prog") || link || lo;
  const map = own("map") || prog;
  return { held: { link, prog, map }, runs: lo || (link && !off) };
}

/** Whether an action is possible: what is gone can't be pinned or detached. */
export function can(s: State, a: Action): boolean {
  const { held, runs } = facts(s);
  if (a === "end") return s.loader;
  if (a === "detach") return runs;
  if (a === "with link" || a === "with netlink") return true;
  return held[a];
}

export function act(s: State, a: Action): State {
  if (!can(s, a)) return s;
  if (a === "end") return { ...s, loader: false };
  if (a === "detach") return { ...s, off: true };
  if (a === "with link") return start("link");
  if (a === "with netlink") return start("netlink");
  return { ...s, pins: KINDS.filter((k) => (k === a) !== s.pins.includes(k)) };
}
