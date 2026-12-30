// A small booking service as parts, requests between them, and checks. A check
// refuses a request only if it is there, the part it runs on isn't the attacker's,
// and the sender doesn't hold what it asks for. The same service written as a
// program (trust-boundaries-experiments/service.py) has to agree in all states.

export type Part = "browser" | "pay" | "server" | "laptop" | "log" | "db";
export type CheckId = "page" | "nights" | "owner" | "admin" | "signed" | "second" | "login" | "norefund" | "append";
export type Goal = "negative" | "unpaid" | "read" | "refund" | "erase";

export interface Check {
  id: CheckId;
  on: Part;
  says: string;
  /** Parts that hold what the check asks to see. */
  asks: Part[];
  /** The reader can add it and take it away. */
  added?: boolean;
}

export const PARTS: { id: Part; name: string }[] = [
  { id: "browser", name: "Visitor’s browser" },
  { id: "pay", name: "Payment provider" },
  { id: "server", name: "Web server" },
  { id: "laptop", name: "Administrator’s laptop" },
  { id: "log", name: "Log store" },
  { id: "db", name: "Database" },
];

export const CHECKS: Check[] = [
  { id: "page", on: "browser", says: "at least 1 night", asks: [] },
  { id: "norefund", on: "pay", says: "the site’s key can’t refund", asks: [], added: true },
  { id: "owner", on: "server", says: "a booking is shown only to its guest or an administrator", asks: ["laptop"] },
  { id: "admin", on: "server", says: "only the administrator’s login can deploy a new version", asks: ["laptop"] },
  { id: "nights", on: "server", says: "at least 1 night, checked on the server", asks: [], added: true },
  { id: "signed", on: "server", says: "“paid” must be signed by the provider", asks: ["pay"], added: true },
  { id: "second", on: "server", says: "a second person approves each deployment", asks: [], added: true },
  { id: "append", on: "log", says: "append-only: no line can be deleted", asks: [], added: true },
  { id: "login", on: "db", says: "requires the server’s password", asks: ["server"] },
];
export const ADDED = CHECKS.filter((c) => c.added).map((c) => c.id);
export const LOSABLE: Part[] = ["pay", "server", "laptop", "log", "db"];

export const GOALS: { id: Goal; says: string }[] = [
  { id: "negative", says: "book −2 nights" },
  { id: "unpaid", says: "have a booking marked as paid without paying" },
  { id: "read", says: "read other guests’ bookings" },
  { id: "refund", says: "issue refunds" },
  { id: "erase", says: "delete the log" },
];

interface Request { from: Part; to: Part; guards: CheckId[]; gives?: Goal; takes?: Part; how: string }
/** What can be sent from each part. `takes` means that it hands over the whole part. */
export const REQUESTS: Request[] = [
  { from: "laptop", to: "server", guards: ["admin", "second"], takes: "server", how: "" },
  { from: "server", to: "db", guards: ["login"], takes: "db", how: "" },
  { from: "browser", to: "server", guards: ["page", "nights"], gives: "negative", how: "by sending the request directly to the server" },
  { from: "browser", to: "server", guards: ["signed"], gives: "unpaid", how: "by forging the “paid” message" },
  { from: "pay", to: "server", guards: ["signed"], gives: "unpaid", how: "with the provider’s signing secret" },
  { from: "browser", to: "server", guards: ["owner"], gives: "read", how: "by requesting them" },
  { from: "laptop", to: "server", guards: ["owner"], gives: "read", how: "with the administrator’s login" },
  { from: "server", to: "pay", guards: ["norefund"], gives: "refund", how: "with the server’s key" },
  { from: "laptop", to: "log", guards: ["append"], gives: "erase", how: "with the administrator’s account" },
  { from: "server", to: "log", guards: ["append"], gives: "erase", how: "with the server’s account" },
];
/** What a compromised part gives directly, with no check in between. */
const INSIDE: { at: Part; gives: Goal; how: string }[] = [
  { at: "db", gives: "negative", how: "by writing it into the database" },
  { at: "db", gives: "unpaid", how: "by writing it into the database" },
  { at: "db", gives: "read", how: "by reading the database" },
  { at: "pay", gives: "refund", how: "from the provider’s own system" },
  { at: "log", gives: "erase", how: "on the log store itself" },
];

export interface State { lost: Part[]; added: CheckId[] }
export const start: State = { lost: [], added: [] };

/** "missing": not there. "void": runs on a compromised part. "yes": the attacker holds what it asks for. */
export type Verdict = "stands" | "missing" | "void" | "yes";

export interface Seen {
  /** Every part the attacker controls, compromised directly or through another. */
  theirs: Part[];
  /** Taken over, and from where. */
  through: Partial<Record<Part, Part>>;
  verdict: Record<CheckId, Verdict>;
  /** How each result is reached, for those that are. */
  can: Partial<Record<Goal, string>>;
  /** Indices of the requests that get the attacker something. */
  open: number[];
}

export function look(s: State): Seen {
  const theirs = new Set<Part>(["browser", ...s.lost]);
  const through: Seen["through"] = {};
  const check = (id: CheckId) => CHECKS.find((c) => c.id === id)!;
  const refuses = (id: CheckId, from: Part): boolean => {
    const c = check(id);
    return (!c.added || s.added.includes(id)) && !theirs.has(c.on) && !c.asks.includes(from);
  };
  const passes = (r: Request) => theirs.has(r.from) && !r.guards.some((g) => refuses(g, r.from));
  for (let grew = true; grew; ) {
    grew = false;
    for (const r of REQUESTS) {
      if (!r.takes || theirs.has(r.takes) || !passes(r)) continue;
      theirs.add(r.takes);
      through[r.takes] = r.from;
      grew = true;
    }
  }
  const can: Seen["can"] = {};
  const open: number[] = [];
  for (const x of INSIDE) if (theirs.has(x.at)) can[x.gives] ??= x.how;
  REQUESTS.forEach((r, i) => {
    if (!passes(r)) return;
    open.push(i);
    if (r.gives) can[r.gives] ??= r.how;
  });
  // A guard that let them in was asked and said yes; the rest of that part is then theirs.
  const letIn = (c: Check) => REQUESTS.some((r) => r.takes === c.on && r.from === through[c.on] && r.guards.includes(c.id));
  const verdict = Object.fromEntries(
    CHECKS.map((c) => [
      c.id,
      c.added && !s.added.includes(c.id) ? "missing" : theirs.has(c.on) && !letIn(c) ? "void" : c.asks.some((p) => theirs.has(p)) ? "yes" : "stands",
    ]),
  ) as Seen["verdict"];
  return { theirs: PARTS.map((p) => p.id).filter((p) => theirs.has(p)), through, verdict, can, open };
}

/** "laptop/nights+signed": the laptop lost, two checks added. "all" adds all five. */
export function parse(text: string): State | null {
  const [lost = "", added = ""] = text.split("/");
  const l = lost ? lost.split("+") : [];
  const a = added === "all" ? ADDED : added ? added.split("+") : [];
  if (!l.every((x) => LOSABLE.includes(x as Part)) || !a.every((x) => ADDED.includes(x as CheckId))) return null;
  return { lost: l as Part[], added: a as CheckId[] };
}
