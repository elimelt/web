// A made-up company of 30 machines as a graph. An arrow a -> b means: whoever
// controls a can take control of b, with something that was left on a. Reach is
// breadth-first search from the lost machine. The same company written as a
// program (how-far-one-login-reaches-experiments/company.py) has to agree for
// every start under every set of changes.

export type Kind = "laptop" | "admin" | "server";
export type Change = "own" | "refuse" | "visits" | "gate" | "out";

export interface Machine {
  id: string;
  name: string;
  /** As it stands on its tile, under the name of its group. */
  short: string;
  kind: Kind;
}

const server = (id: string, name: string): Machine => ({ id, name, short: name, kind: "server" });
export const MACHINES: Machine[] = [
  ...Array.from({ length: 20 }, (_, i): Machine => ({ id: `l${i + 1}`, name: `Laptop ${i + 1}`, short: `Laptop ${i + 1}`, kind: "laptop" })),
  { id: "m-oda", name: "Oda’s machine", short: "Oda", kind: "admin" },
  { id: "m-thijs", name: "Thijs’s machine", short: "Thijs", kind: "admin" },
  server("directory", "Directory"),
  server("updates", "Updates"),
  server("backup", "Backup"),
  server("files", "Files"),
  server("payroll", "Payroll"),
  server("shop", "Shop"),
  server("database", "Database"),
  server("log", "Log"),
];
export const byId = new Map(MACHINES.map((m) => [m.id, m]));

/** Laptops on which an administrator helped last month, with a session that is still open. */
export const VISITS: Record<string, "oda" | "thijs"> = { l4: "oda", l13: "oda", l11: "thijs", l18: "thijs" };

export const CHANGES: { id: Change; says: string }[] = [
  { id: "own", says: "Every machine gets a local administrator password of its own" },
  { id: "refuse", says: "Laptops and the administrators’ machines refuse connections from laptops" },
  { id: "visits", says: "Administrators no longer use their own accounts on staff laptops" },
  { id: "gate", says: "Servers can be administered only from Oda’s and Thijs’s machines, and by Backup" },
  { id: "out", says: "Servers open only connections on a list, such as Backup’s to the servers" },
];

export type Account = "oda" | "thijs" | "backup" | "local";
/** "runs": the machine does what this server hands it, so nobody has to sign in. */
export type Way = Account | "runs";

/** What is left on a machine that opens others. */
function kept(m: Machine, on: Change[]): Account[] {
  if (m.kind === "admin") return [m.id === "m-oda" ? "oda" : "thijs"];
  const image: Account[] = m.kind === "laptop" || m.id === "updates" ? ["local"] : [];
  if (m.kind === "server") return ["oda", "thijs", "backup", ...image];
  return VISITS[m.id] && !on.includes("visits") ? [VISITS[m.id], ...image] : image;
}

function opens(a: Account, to: Machine, on: Change[]): boolean {
  if (a === "backup") return to.kind === "server";
  if (a === "local") return !on.includes("own") && (to.kind === "laptop" || to.id === "updates");
  return true;
}

/** With "refuse", these take no connection from a laptop. */
const REFUSE_LAPTOPS: Kind[] = ["laptop", "admin"];

function lets(from: Machine, to: Machine, a: Account, on: Change[]): boolean {
  const backing = from.id === "backup" && a === "backup";
  if (on.includes("refuse") && from.kind === "laptop" && REFUSE_LAPTOPS.includes(to.kind)) return false;
  if (on.includes("out") && from.kind === "server" && !backing) return false;
  if (on.includes("gate") && to.kind === "server" && from.kind !== "admin" && !backing) return false;
  return true;
}

/** How whoever holds `from` takes `to` in one step, or null. */
export function arrow(from: Machine, to: Machine, on: Change[]): Way | null {
  if (from === to) return null;
  for (const a of kept(from, on)) if (opens(a, to, on) && lets(from, to, a, on)) return a;
  return from.id === "directory" || from.id === "updates" ? "runs" : null;
}

export interface Found { step: number; from: Machine; way: Way }
/** Every machine reached from `start`, with the arrow that reached it first. */
export function reach(start: string, on: Change[]): Map<string, Found | null> {
  const found = new Map<string, Found | null>([[start, null]]);
  let edge = [byId.get(start)!];
  for (let step = 1; edge.length; step++) {
    const next: Machine[] = [];
    for (const from of edge)
      for (const to of MACHINES) {
        if (found.has(to.id)) continue;
        const way = arrow(from, to, on);
        if (!way) continue;
        found.set(to.id, { step, from, way });
        next.push(to);
      }
    edge = next;
  }
  return found;
}

export interface State { start: string; on: Change[] }
export const start: State = { start: "l8", on: [] };

export interface Counts { each: Map<string, number>; average: number; worst: number }
export function counts(on: Change[]): Counts {
  const each = new Map(MACHINES.map((m) => [m.id, reach(m.id, on).size]));
  const all = [...each.values()];
  return {
    each,
    average: all.reduce((a, b) => a + b, 0) / all.length,
    worst: Math.max(...MACHINES.filter((m) => m.kind === "laptop").map((m) => each.get(m.id)!)),
  };
}

/** "8/own+visits": Laptop 8 lost, two changes made. "all" makes all five. */
export function parse(text: string): State | null {
  const [from = "", list = ""] = text.split("/");
  const id = /^\d+$/.test(from) ? `l${from}` : from;
  const on = list === "all" ? CHANGES.map((c) => c.id) : list ? list.split("+") : [];
  if (!byId.has(id) || !on.every((c) => CHANGES.some((x) => x.id === c))) return null;
  return { start: id, on: on as Change[] };
}

// ---- The steps in words

const NAME = { oda: "Oda", thijs: "Thijs" } as const;
const owner = (a: "oda" | "thijs") => `${NAME[a]}’s account`;

function list(ms: Machine[]): string {
  const said: string[] = [];
  const of = (k: Kind) => ms.filter((m) => m.kind === k);
  const [l, a, s] = [of("laptop"), of("admin"), of("server")];
  if (l.length) said.push(l.length === 1 ? l[0].name : l.length === 20 ? "all 20 laptops" : `the other ${l.length} laptops`);
  if (a.length) said.push(a.length === 2 ? "both administrators’ machines" : a[0].name);
  if (s.length) said.push(s.length === 1 ? s[0].name : s.length === 8 ? "all 8 servers" : `the other ${s.length} servers`);
  return said.length < 3 ? said.join(" and ") : `${said.slice(0, -1).join(", ")} and ${said.at(-1)}`;
}

/** One sentence for each step and way. */
export function story(s: State): { step: number; says: string }[] {
  const groups = new Map<string, { f: Found; to: Machine[] }>();
  for (const [id, f] of reach(s.start, s.on)) {
    if (!f) continue;
    const key = `${f.step} ${f.way} ${f.from.id}`;
    if (!groups.has(key)) groups.set(key, { f, to: [] });
    groups.get(key)!.to.push(byId.get(id)!);
  }
  if (!groups.size) return [{ step: 0, says: stuck(s) }];
  return [...groups.values()].map(({ f, to }) => {
    const at = f.from.kind === "admin" ? `used on ${f.from.name}` : `left on ${f.from.name}`;
    const says =
      f.way === "local" ? `The local password that the laptops share opens ${list(to)}.`
      : f.way === "backup" ? `The backup account, ${f.from.id === "backup" ? "used" : "left"} on ${f.from.name}, opens ${list(to)}.`
      : f.way === "runs" ? (f.from.id === "updates" ? `Updates hands out software, and ${list(to)} install it.` : `Directory decides who controls ${list(to)}.`)
      : `${owner(f.way)}, ${at}, opens ${list(to)}.`;
    return { step: f.step, says };
  });
}

function stuck(s: State): string {
  const m = byId.get(s.start)!;
  if (m.kind === "server") return `Oda’s, Thijs’s and the backup account were left on ${m.name}, but the list has no connection that could use them.`;
  const visitor = s.on.includes("visits") ? undefined : VISITS[m.id];
  const local = s.on.includes("own") ? "the local password opens nothing else" : "no machine takes the shared password from here";
  return visitor ? `${owner(visitor)} was left on ${m.name}, but no machine takes it from here, and ${local}.` : `${m.name} is the end of it: ${local}.`;
}
