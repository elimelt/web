// Machine B's half of Lamport's algorithm, fed by the messages of one run of
// lamport.py (inbox.json). Whoever drives it decides what arrives next.

import run from "./inbox.json" with { type: "json" };

export type Sender = "A" | "C" | "D";
export const SENDERS: Sender[] = ["A", "C", "D"];
export const ASKED = run.asked;
export interface Message {
  kind: string;
  stamp: number;
}
const MAIL = Object.fromEntries(SENDERS.map((s) => [s, run.mail[s].map(([kind, stamp]) => ({ kind, stamp }) as Message)])) as Record<Sender, Message[]>;

export interface State {
  /** Messages still on each link, the oldest first. */
  links: Record<Sender, Message[]>;
  /** A writes until told to finish; only then does its release exist. */
  aWrites: boolean;
  line: { name: string; stamp: number }[];
  heard: Record<Sender, number>;
  bWrites: boolean;
}

export const start = (): State => ({
  links: { A: MAIL.A.slice(0, run.beforeRelease.A), C: MAIL.C, D: MAIL.D },
  aWrites: true,
  line: [{ name: "B", stamp: ASKED }],
  heard: { A: 0, C: 0, D: 0 },
  bWrites: false,
});

const after = (stamp: number, name: string) => stamp > ASKED || (stamp === ASKED && name > "B");

export const first = (s: State): boolean => s.line[0].name === "B";
export const missing = (s: State): Sender[] => SENDERS.filter((n) => !after(s.heard[n], n));

export function deliver(s: State, from: Sender, which = 0): State {
  const m = s.links[from][which];
  if (!m || s.bWrites) return s;
  let line = s.line;
  if (m.kind === "request") line = [...line, { name: from, stamp: m.stamp }].sort((x, y) => x.stamp - y.stamp || (x.name < y.name ? -1 : 1));
  if (m.kind === "release") line = line.filter((x) => x.name !== from);
  const next: State = {
    ...s,
    links: { ...s.links, [from]: s.links[from].filter((_, i) => i !== which) },
    line,
    heard: { ...s.heard, [from]: Math.max(s.heard[from], m.stamp) },
  };
  return { ...next, bWrites: first(next) && !missing(next).length };
}

export function finish(s: State): State {
  if (!s.aWrites) return s;
  return { ...s, aWrites: false, links: { ...s.links, A: [...s.links.A, ...MAIL.A.slice(run.beforeRelease.A)] } };
}
