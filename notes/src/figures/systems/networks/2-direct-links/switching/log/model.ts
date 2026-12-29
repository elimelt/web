// The LAN as a log of events. Every switch acts on its own table and nothing
// else: it writes down the port a source address came in on, then looks the
// destination up. The same rule as switch.py beside the note. Tested on logs
// that Linux bridges replayed.

import { CABLES, HOSTS, SPARE, SWITCHES, far, portOf, swOf, type End, type Host, type Sw } from "../drawing.ts";

export type To = Host | "*";

/** A frame arriving at a switch port. `entry` is the log entry that counts its copies. */
interface Copy {
  src: Host;
  to: To;
  at: End;
  entry: number;
}

export interface Hop {
  from: End;
  /** The switch had the address in its table; otherwise it flooded. */
  knew: boolean;
}

export interface Entry {
  kind: "power" | "send" | "move" | "in" | "out" | "wait";
  src?: Host;
  to?: To;
  /** For a move, the switch C went to. */
  sw?: Sw;
  /** Switches that knew the destination, and switches that flooded, in the order the frame met them. */
  knew: Sw[];
  flooded: Sw[];
  /** Switches that had this source, or the moved host, on another port. */
  corrected: Sw[];
  /** Switches whose port went dead with something in the table for it. */
  forgot: Sw[];
  got: Record<Host, number>;
  /** Copies were still circling after every switch had seen the frame many times. */
  endless: boolean;
  /** A cable came out while copies were circling. */
  stopped: boolean;
}

export interface Lan {
  table: Record<Sw, Map<Host, number>>;
  at: Record<Host, End>;
  spare: boolean;
  copies: Copy[];
  log: Entry[];
  /** What the drawing shows of the last event. */
  hops: Hop[];
  sender: Host | null;
}

const none = (): Record<Host, number> => ({ A: 0, B: 0, C: 0 });
const entry = (kind: Entry["kind"], more: Partial<Entry> = {}): Entry => ({ kind, knew: [], flooded: [], corrected: [], forgot: [], got: none(), endless: false, stopped: false, ...more });

export function powerOn(): Lan {
  return {
    table: { 1: new Map(), 2: new Map(), 3: new Map() },
    at: { A: "1.1", B: "2.1", C: "3.1" },
    spare: false,
    copies: [],
    log: [entry("power")],
    hops: [],
    sender: null,
  };
}

/** What one switch does with one copy: learn, look up, and give the ports to send it out of. */
export function handle(table: Map<Host, number>, src: Host, to: To, cameIn: number): { out: number[]; knew: boolean } {
  table.set(src, cameIn);
  const port = to === "*" ? undefined : table.get(to);
  const out = port === undefined ? [1, 2, 3, 4] : [port];
  return { out: out.filter((p) => p !== cameIn), knew: port !== undefined };
}

const add = <T>(list: T[], x: T): void => {
  if (!list.includes(x)) list.push(x);
};

/** Moves every copy one switch further. */
export function hop(lan: Lan): void {
  const next: Copy[] = [];
  lan.hops = [];
  for (const c of lan.copies) {
    const sw = swOf(c.at);
    const e = lan.log[c.entry];
    const before = lan.table[sw].get(c.src);
    if (before !== undefined && before !== portOf(c.at)) add(e.corrected, sw);
    const { out, knew } = handle(lan.table[sw], c.src, c.to, portOf(c.at));
    add(knew ? e.knew : e.flooded, sw);
    for (const p of out) {
      const from: End = `${sw}.${p as 1}`;
      const here = HOSTS.find((h) => lan.at[h] === from);
      const to = far(from);
      if (here) e.got[here]++;
      else if (to && (lan.spare || !SPARE.includes(from))) next.push({ ...c, at: to });
      else continue;
      lan.hops.push({ from, knew });
    }
  }
  lan.copies = next;
}

const LONG = 12;

const clone = (lan: Lan): Lan => ({
  ...lan,
  table: { 1: new Map(lan.table[1]), 2: new Map(lan.table[2]), 3: new Map(lan.table[3]) },
  copies: [...lan.copies],
  log: lan.log.map((e) => ({ ...e, got: { ...e.got }, knew: [...e.knew], flooded: [...e.flooded], corrected: [...e.corrected] })),
});

export function send(lan: Lan, src: Host, to: To): void {
  const before = lan.copies.length;
  lan.log.push(entry("send", { src, to }));
  lan.copies.push({ src, to, at: lan.at[src], entry: lan.log.length - 1 });
  lan.sender = src;
  const trial = clone(lan);
  for (let i = 0; i < LONG; i++) hop(trial);
  if (trial.copies.length > before) {
    lan.log.at(-1)!.endless = true;
    for (let i = 0; i < 3; i++) hop(lan); // once around; the rest is for the clock
    return;
  }
  if (before) {
    // A frame sent into a storm: the clock carries it along with the rest.
    hop(lan);
    return;
  }
  const all: Hop[] = [];
  while (lan.copies.length) {
    hop(lan);
    all.push(...lan.hops);
  }
  lan.hops = all;
}

function forgetPort(lan: Lan, end: End, e: Entry): void {
  const table = lan.table[swOf(end)];
  for (const [h, p] of [...table]) {
    if (p !== portOf(end)) continue;
    table.delete(h);
    add(e.forgot, swOf(end));
  }
}

const quiet = (lan: Lan): void => {
  lan.hops = [];
  lan.sender = null;
};

/** The socket C would take on a switch: the first free one. */
export function freeSocket(lan: Lan, sw: Sw): End {
  const taken = (["A", "B"] as Host[]).map((h) => lan.at[h]);
  return taken.includes(`${sw}.1`) ? `${sw}.2` : `${sw}.1`;
}

export function move(lan: Lan, sw: Sw): void {
  if (swOf(lan.at.C) === sw) return;
  const e = entry("move", { sw });
  forgetPort(lan, lan.at.C, e);
  lan.at.C = freeSocket(lan, sw);
  lan.log.push(e);
  if (!lan.copies.length) quiet(lan);
}

export function cable(lan: Lan, spare: boolean): void {
  if (lan.spare === spare) return;
  const e = entry(spare ? "in" : "out");
  lan.spare = spare;
  lan.log.push(e);
  if (!spare) {
    for (const end of SPARE) forgetPort(lan, end, e);
    e.stopped = lan.copies.length > 0;
    lan.copies = lan.copies.filter((c) => !SPARE.includes(c.at));
    while (lan.copies.length) hop(lan);
  }
  quiet(lan);
}

/** Nobody speaks for 300 seconds, and every entry runs out. */
export function wait(lan: Lan): void {
  if (lan.copies.length) return;
  for (const sw of SWITCHES) lan.table[sw].clear();
  lan.log.push(entry("wait"));
  quiet(lan);
}

/** One word of a script: "A>C", "C>*", "C@1", "in", "out", "wait". */
export function act(lan: Lan, word: string): void {
  if (word === "in" || word === "out") cable(lan, word === "in");
  else if (word === "wait") wait(lan);
  else if (word[1] === "@") move(lan, Number(word[2]) as Sw);
  else send(lan, word[0] as Host, word[2] as To);
}

export function play(script: string): Lan {
  const lan = powerOn();
  for (const word of script.split(" ").filter(Boolean)) act(lan, word);
  return lan;
}

const list = (xs: string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const names = (sws: Sw[]): string => list(sws.map((s) => `S${s}`));
const s = (xs: unknown[], one: string, many: string): string => (xs.length === 1 ? one : many);

/** One log entry in words: what happened, and what the switches made of it. */
export function tell(e: Entry): { what: string; said: string } {
  switch (e.kind) {
    case "power":
      return { what: "Power on", said: "Every table is empty." };
    case "wait":
      return { what: "Five quiet minutes", said: "Every entry has run out." };
    case "in":
      return { what: "Spare cable in", said: "There are now two ways around. No table changes." };
    case "out":
      return { what: "Spare cable out", said: `${e.stopped ? "The circling stops. " : ""}${e.forgot.length ? `${names(e.forgot)} ${s(e.forgot, "forgets", "forget")} what came in on it.` : "No table changes."}` };
    case "move":
      return { what: `C moves to S${e.sw}`, said: e.forgot.length ? `${names(e.forgot)} sees the port go dead and forgets C. No other table changes.` : "No table held it, so none changes." };
  }
  const { knew, flooded, got, to, src } = e;
  const what = to === "*" ? `${src} to everyone` : `${src} to ${to}`;
  if (e.endless) {
    const most = Math.max(...HOSTS.map((h) => got[h]));
    return { what, said: `It never stops. Copies so far: A ${got.A}, B ${got.B}, C ${got.C}.${most > 2 ? ` ${names(e.corrected)} ${s(e.corrected, "keeps", "keep")} changing where ${src} is.` : ""}` };
  }
  const heard = HOSTS.filter((h) => got[h]);
  const fixed = e.corrected.length ? ` ${names(e.corrected)} ${s(e.corrected, "corrects", "correct")} where ${src} is.` : "";
  if (to === "*") return { what, said: `${names(flooded)} ${s(flooded, "floods", "flood")} it. ${heard.length ? `${list(heard)} ${s(heard, "gets", "get")} it.` : "Nobody gets it."}${fixed}` };
  const steps = [knew.length ? `${names(knew)} ${s(knew, "has", "have")} ${to} in the table` : "", flooded.length ? `${names(flooded)} ${s(flooded, "doesn’t", "don’t")} and ${s(flooded, "floods", "flood")}` : ""].filter(Boolean);
  const how = knew.length ? `${steps.join("; ")}.` : `${names(flooded)} ${s(flooded, "doesn’t", "don’t")} have ${to} in the table and ${s(flooded, "floods", "flood")}.`;
  const others = heard.filter((h) => h !== to);
  const end = got[to!] ? (others.length ? `${to} gets it, and so does ${list(others)}.` : `Only ${to} gets it.`) : others.length ? `${to} never gets it. ${list(others)} does.` : "Nobody gets it.";
  return { what, said: `${how} ${end}${fixed}` };
}

export { CABLES };
