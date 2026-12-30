// Paxos as a table: rows are ballots, columns are servers. One tap on a cell
// is one exchange between that ballot's proposer and that server: first the
// prepare request, and once the ballot has its majority, the accept
// request. Cells left alone are lost messages, abandoned rows are crashed
// proposers. The test checks that this reaches exactly the vote tables that
// free-running messages reach (check_paxos.py in the note's experiments).

export const VALUES = ["A", "B", "C"] as const;
export type Value = (typeof VALUES)[number];
export const SERVERS = 3;
export const MAJORITY = 2;

export interface Vote {
  ballot: number;
  value: Value;
}
export interface Server {
  promised: number;
  accepted: Vote | null;
}
/** What a server answered when a ballot asked it. */
export interface Promise_ {
  server: number;
  had: Vote | null;
}
export interface Ballot {
  promises: Promise_[];
  /** Fixed by the answers of the first majority. */
  offer: Value | null;
  /** The answer that fixed it, or null if the ballot was free. */
  because: Promise_ | null;
  /** Servers that accepted, whether or not they still remember. */
  votes: number[];
  /** Those of them whose disk has been wiped since. */
  forgotten: number[];
}
export interface Table {
  servers: Server[];
  /** Index 0 is ballot 1. */
  ballots: Ballot[];
  wiped: number[];
  moves: Move[];
}

/** "12": ballot 1's proposer reaches server 2. "w2": server 2's disk is wiped. */
export type Move = string;
export type Kind = "ask" | "offer";

export const empty = (ballots = 3): Table => ({
  servers: Array.from({ length: SERVERS }, () => ({ promised: 0, accepted: null })),
  ballots: Array.from({ length: ballots }, () => ({ promises: [], offer: null, because: null, votes: [], forgotten: [] })),
  wiped: [],
  moves: [],
});

/** What a tap on this cell would do now, or null if nothing can happen there. */
export function open(t: Table, ballot: number, server: number): Kind | null {
  const b = t.ballots[ballot - 1];
  const s = t.servers[server - 1];
  if (b.votes.includes(server)) return null;
  if (b.offer) return ballot >= s.promised ? "offer" : null;
  if (b.promises.some((p) => p.server === server)) return null;
  return ballot > s.promised ? "ask" : null;
}

/** The value a ballot may offer: the one accepted in the highest ballot reported, else its own. */
export function pick(promises: Promise_[]): Promise_ | null {
  let top: Promise_ | null = null;
  for (const p of promises) if (p.had && (!top || p.had.ballot > top.had!.ballot)) top = p;
  return top;
}

export function play(t: Table, move: Move): Table {
  const server = Number(move[1]);
  if (move[0] === "w") {
    if (!(server >= 1 && server <= SERVERS)) return t;
    return {
      ...t,
      servers: t.servers.map((s, i) => (i === server - 1 ? { promised: 0, accepted: null } : s)),
      ballots: t.ballots.map((b) => (b.votes.includes(server) ? { ...b, forgotten: [...new Set([...b.forgotten, server])] } : b)),
      wiped: [...t.wiped, server],
      moves: [...t.moves, move],
    };
  }
  const ballot = Number(move[0]);
  if (!t.ballots[ballot - 1] || !t.servers[server - 1]) return t;
  const kind = open(t, ballot, server);
  if (!kind) return t;
  const s = t.servers[server - 1];
  let b = t.ballots[ballot - 1];
  let next: Server;
  if (kind === "ask") {
    const promises = [...b.promises, { server, had: s.accepted }];
    const because = promises.length === MAJORITY ? pick(promises) : null;
    const offer = promises.length === MAJORITY ? (because?.had!.value ?? VALUES[ballot - 1]) : null;
    b = { ...b, promises, offer, because };
    next = { ...s, promised: ballot };
  } else {
    b = { ...b, votes: [...b.votes, server] };
    next = { promised: ballot, accepted: { ballot, value: b.offer! } };
  }
  return {
    servers: t.servers.map((x, i) => (i === server - 1 ? next : x)),
    ballots: t.ballots.map((x, i) => (i === ballot - 1 ? b : x)),
    wiped: t.wiped,
    moves: [...t.moves, move],
  };
}

export const replay = (moves: readonly Move[], ballots = 3): Table => moves.reduce(play, empty(ballots));
export const parse = (s: string): Move[] => s.split(" ").filter(Boolean);

export const won = (b: Ballot): boolean => b.votes.length >= MAJORITY;
/** Values that a majority has accepted in some ballot. */
export const chosen = (t: Table): Value[] => [...new Set(t.ballots.filter(won).map((b) => b.offer!))];

export interface Goal {
  id: string;
  text: string;
  met: (t: Table) => boolean;
}

export const GOALS: Goal[] = [
  { id: "other", text: "Ballot 2 chooses A, although its own value is B.", met: (t) => won(t.ballots[1]) && t.ballots[1].offer === "A" },
  {
    id: "changed",
    text: "One server accepts two different values.",
    met: (t) => [1, 2, 3].some((s) => new Set(t.ballots.filter((b) => b.votes.includes(s)).map((b) => b.offer)).size > 1),
  },
  { id: "double", text: "Two different values are chosen. This can’t happen.", met: (t) => chosen(t).length > 1 },
  {
    id: "full",
    text: "Every server has accepted a value, and none is chosen.",
    met: (t) => [1, 2, 3].every((s) => t.ballots.some((b) => b.votes.includes(s))) && !chosen(t).length,
  },
  {
    id: "duel",
    text: "All three ballots have promises from a majority, and no value is accepted.",
    met: (t) => t.ballots.length === 3 && t.ballots.every((b) => b.offer) && t.ballots.every((b) => !b.votes.length),
  },
];

/** One sentence on what the last move did. */
export function say(t: Table): string {
  const move = t.moves.at(-1);
  if (!move) return "";
  const s = Number(move[1]);
  if (move[0] === "w") return `S${s} restarts with an empty disk: no promise and no accepted value.`;
  const n = Number(move[0]);
  const b = t.ballots[n - 1];
  const owner = VALUES[n - 1];
  if (b.votes.includes(s)) {
    const all = chosen(t);
    const first = `S${s} accepts ${b.offer} in ballot ${n}.`;
    if (b.votes.length !== MAJORITY) return first;
    if (all.length > 1) return `${first} ${all.join(" and ")} are now both chosen.`;
    const again = t.ballots.some((x, i) => i !== n - 1 && won(x));
    return `${first} Two of three servers have now accepted it in this ballot, so ${b.offer} is chosen${again ? " again" : ""}.`;
  }
  const had = b.promises.find((p) => p.server === s)!.had;
  const told = had ? `reports ${had.value}, accepted in ballot ${had.ballot}` : "reports no accepted value";
  const first = n > 1 ? `S${s} promises to refuse ${n === 2 ? "ballot 1" : "ballots 1 and 2"} and ${told}.` : `S${s} promises ballot 1 and ${told}.`;
  if (b.promises.length < MAJORITY) return first;
  if (!b.because) return `${first} Neither reply contains a value, so ballot ${n} proposes its own, ${owner}.`;
  const reports = b.promises.filter((p) => p.had);
  const clash = reports.length === 2 && reports[0].had!.ballot !== reports[1].had!.ballot;
  const why = clash ? `The highest ballot reported is ${b.because.had!.ballot}, with ${b.offer}.` : "";
  return `${first}${why && ` ${why}`} Ballot ${n} ${b.offer === owner ? `proposes ${owner}` : `must propose ${b.offer} instead of its own value, ${owner}`}.`;
}
