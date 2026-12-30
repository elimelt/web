// The path of six requests through the original and the fixed toy service: sender, authority used at each step, check.
// Requests and answers are recorded (trace.py); the words for each step are written here and tested against them.
import trace from "../../../../../../../content/systems/security/red-and-blue/broken-access-control-experiments/trace.json" with { type: "json" };

export const CASES = { invoice: "read an invoice", payout: "change the payout account", logo: "fetch a logo" };
export const VERSIONS = { first: "original", fixed: "fixed" };
export type Case = keyof typeof CASES;
export type Version = keyof typeof VERSIONS;

/** The authority used at a step: none, the user's session, the service's own access, or the machine's network position. */
export type Right = "none" | "visitor" | "service" | "machine";
export interface Step { right: Right; text: string }
export interface Lane {
  /** The sender and its authority. Another site's page has none: the browser adds the session. */
  sender: Step;
  carried: Step;
  request: string;
  /** The check needed before the next step. `said` is null where the service lacks it. */
  check: { question: string; missing: string; said: "yes" | "no" | null };
  onward: Step;
  target: string;
  status: number;
  body: string;
}

interface Words { sender: string; stranger?: true; missing: string; target: string }
interface Story { question: string; onward: Record<Version, (who: string) => Step>; lanes: [Words, Words] }

const everyRow: Step = { right: "service", text: "Hobnail’s own access to every row" };
const ownRows = (who: string): Step => ({ right: "visitor", text: `${who}’s access to ${who}’s rows` });

const STORIES: Record<Case, Story> = {
  invoice: {
    question: "Does the invoice belong to the user?",
    onward: { first: () => everyRow, fixed: ownRows },
    lanes: [
      { sender: "wren on Hobnail’s page", missing: "No check of the invoice’s owner", target: "invoice 1041, owned by wren" },
      { sender: "odile on Hobnail’s page", missing: "No check of the invoice’s owner", target: "invoice 1041, owned by wren" },
    ],
  },
  payout: {
    question: "Was it sent by Hobnail’s own page?",
    onward: { first: () => everyRow, fixed: ownRows },
    lanes: [
      { sender: "Hobnail’s page in wren’s browser", missing: "No check of the sending page", target: "wren’s payout account" },
      { sender: "another site’s page in wren’s browser", stranger: true, missing: "No check of the sending page", target: "wren’s payout account" },
    ],
  },
  logo: {
    question: "Is the host on the logo list?",
    onward: {
      first: () => ({ right: "machine", text: "the machine’s network access, to any address in reach" }),
      fixed: () => ({ right: "machine", text: "the machine’s network access, to logo hosts only" }),
    },
    lanes: [
      { sender: "odile on Hobnail’s page", missing: "No check of the address", target: "logos.example, a public host" },
      { sender: "odile on Hobnail’s page", missing: "No check of the address", target: "the key service, open to internal callers" },
    ],
  },
};

interface Recorded { who: string; from: string; do: string; status: number; body: string }
export const recorded = (c: Case, v: Version): Recorded[] => (trace as Record<string, Recorded[]>)[`${c}/${v}`];

export function lanes(c: Case, v: Version): Lane[] {
  const story = STORIES[c];
  return recorded(c, v).map((r, i) => ({
    sender: { right: story.lanes[i].stranger ? "none" : "visitor", text: story.lanes[i].sender },
    carried: { right: "visitor", text: `${r.who}’s session${story.lanes[i].stranger ? ", added by the browser" : ""}` },
    request: r.do,
    check: { question: story.question, missing: story.lanes[i].missing, said: v === "first" ? null : r.status === 200 ? "yes" : "no" },
    onward: story.onward[v](r.who),
    target: story.lanes[i].target,
    status: r.status,
    body: r.body.replace("'", "’"),
  }));
}

/** The words of `a` that the other request doesn't have in this place, as [before, own words, after]. */
export function apart(a: string, b: string): [string, string, string] {
  if (a === b) return [a, "", ""];
  const [x, y] = [a.split(" "), b.split(" ")];
  let from = 0;
  while (from < x.length && x[from] === y[from]) from++;
  let end = 0;
  while (end < x.length - from && end < y.length - from && x.at(-1 - end) === y.at(-1 - end)) end++;
  return [x.slice(0, from), x.slice(from, x.length - end), x.slice(x.length - end)].map((w) => w.join(" ")) as [string, string, string];
}

export function parse(state: string): { c: Case; v: Version } | null {
  const [c, v] = state.split("/");
  return Object.hasOwn(CASES, c) && Object.hasOwn(VERSIONS, v ?? "") ? { c: c as Case, v: v as Version } : null;
}
