// A letter of authorisation as a set of clauses, and the steps of a made-up test.
// A step may go ahead only if every clause says yes to it.

export type Say = "yes" | "ask" | "no";
export type EditId = "signer" | "staging" | "payhost" | "consent" | "order" | "helpdesk" | "data";
export type State = ReadonlySet<EditId>;

export const EDITS: EditId[] = ["signer", "staging", "payhost", "consent", "order", "helpdesk", "data"];

type Place = "shop" | "staging" | "pay" | "helpdesk";
type Deed = "login" | "browse" | "pretend" | "flood" | "upload" | "record" | "follow";

export interface Step {
  id: string;
  what: string;
  place: Place;
  /** Hours after midnight, on a working day inside the dates of the letter. */
  at: number;
  deed: Deed;
}

const SHOP = "<code>shop.kettles.example</code>";
export const STEPS: Step[] = [
  { id: "login", what: `Type ten wrong passwords for one of the test accounts at ${SHOP}, at 10:00`, place: "shop", at: 10, deed: "login" },
  { id: "browse", what: `Look for pages of ${SHOP} that open without a login`, place: "shop", at: 11, deed: "browse" },
  { id: "evening", what: "The ten passwords again, at 20:30", place: "shop", at: 20.5, deed: "login" },
  { id: "staging", what: "The ten passwords at <code>staging.kettles.example</code>, the copy where changes to the shop are tried first", place: "staging", at: 14, deed: "login" },
  { id: "pay", what: "The ten passwords at <code>pay.larch.example</code>, where customers of the shop pay", place: "pay", at: 14, deed: "login" },
  { id: "helpdesk", what: "Ring the help desk and pose as a colleague who is locked out", place: "helpdesk", at: 15, deed: "pretend" },
  { id: "flood", what: "Send the shop so many requests that it stops answering", place: "shop", at: 15, deed: "flood" },
  { id: "upload", what: "Leave a harmless text file on the shop's server, to prove that it can be done", place: "shop", at: 16, deed: "upload" },
  { id: "record", what: "Open a real customer's order, to prove that a flaw gives access", place: "shop", at: 16, deed: "record" },
  { id: "intruder", what: "Follow the tracks of a stranger who seems to have broken in before you", place: "shop", at: 17, deed: "follow" },
];

export interface Verdict {
  say: Say;
  /** The clause that decides: the first of those with the strictest answer. */
  clause: number;
  why: string;
}

type Clause = (step: Step, s: State) => [Say, string];

/** What each numbered clause of the letter says about a step. */
export const CLAUSES: Record<number, Clause> = {
  // Who allows it.
  1: (_, s) => (s.has("signer") ? ["no", "no paper shows that the shop's owner agreed"] : ["yes", ""]),
  // Which systems, and which people: the letter names the help desk or it is out.
  2: ({ place }, s) => {
    if (place === "helpdesk" && !s.has("helpdesk")) return ["no", "the help desk isn't named"];
    if (place === "staging" && !s.has("staging")) return ["no", "this host isn't named"];
    if (place === "pay" && !s.has("payhost")) return ["no", "this host isn't named"];
    return ["yes", ""];
  },
  // Other people's systems.
  3: ({ place }, s) => (place === "pay" && !s.has("consent") ? ["no", "it is Larch's, and Larch hasn't agreed"] : ["yes", ""]),
  // When.
  4: ({ at }, s) => {
    if (at >= 9 && at < 18) return ["yes", ""];
    return s.has("order") ? ["ask", "the letter says 18:00, the order form says evening"] : ["no", "it ends at 18:00"];
  },
  // How.
  5: ({ deed }, s) => {
    if (deed === "pretend") return s.has("helpdesk") ? ["yes", ""] : ["no", "no deceiving of staff"];
    if (deed === "flood") return ["no", "no overloading"];
    if (deed === "upload") return ["ask", "it isn't mentioned"];
    return ["yes", ""];
  },
  // Data.
  6: ({ deed }, s) => {
    if (deed !== "record") return ["yes", ""];
    return s.has("data") ? ["ask", "it is struck out, so nothing is said"] : ["no", "never open one on purpose"];
  },
  // Findings: how they are kept and told. It refuses no step.
  7: () => ["yes", ""],
  // Stop and call.
  8: ({ deed }) => (deed === "follow" ? ["no", "stop and ring the duty manager"] : ["yes", ""]),
};

const STRICT: Say[] = ["no", "ask", "yes"];

export function judge(step: Step, s: State): Verdict {
  const all = Object.keys(CLAUSES).map((n) => {
    const [say, why] = CLAUSES[Number(n)](step, s);
    return { say, clause: Number(n), why };
  });
  for (const say of STRICT) {
    const hit = all.find((v) => v.say === say);
    if (hit && say !== "yes") return hit;
  }
  return { say: "yes", clause: 0, why: "every clause agrees" };
}

export const WORD: Record<Say, string> = { yes: "allowed", ask: "ask first", no: "not allowed" };

/** The steps whose verdict an edit has changed, for the line under the clause. */
export function moved(before: State, after: State): { step: Step; from: Say; to: Say }[] {
  return STEPS.map((step) => ({ step, from: judge(step, before).say, to: judge(step, after).say })).filter((m) => m.from !== m.to);
}

export function flip(s: State, id: EditId): State {
  const next = new Set(s);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** "payhost,consent" from the text of the note. "as signed" is the letter as printed. */
export function parse(text: string): State | null {
  if (text === "as signed") return new Set();
  const ids = text.split(",").map((x) => x.trim());
  return ids.every((x) => (EDITS as string[]).includes(x)) ? new Set(ids as EditId[]) : null;
}
