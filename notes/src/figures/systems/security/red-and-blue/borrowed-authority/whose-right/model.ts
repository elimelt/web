// The path of six requests to the toy service, before and after mending: who sends, whose right is used, what is asked.
// Requests and answers are recorded (trace.py); the words for each step are written here and tested against them.
import trace from "../../../../../../../content/systems/security/red-and-blue/borrowed-authority-experiments/trace.json" with { type: "json" };

export const CASES = { invoice: "read an invoice", payout: "change the payout account", logo: "fetch a logo" };
export const VERSIONS = { first: "as first written", mended: "mended" };
export type Case = keyof typeof CASES;
export type Version = keyof typeof VERSIONS;

/** Whose right carries a step: the visitor's session, the service's own, or the machine's place in the network. */
export type Right = "visitor" | "service" | "machine";
export interface Step { right: Right; text: string }
export interface Lane {
  sender: string;
  carried: Step;
  request: string;
  /** What has to be asked before going on. `said` is null where the service doesn't ask. */
  check: { question: string; missing: string; said: "yes" | "no" | null };
  onward: Step;
  target: string;
  status: number;
  body: string;
}

interface Words { sender: string; missing: string; target: string }
interface Story { question: string; onward: Record<Version, (who: string) => Step>; lanes: [Words, Words] }

const everyRow: Step = { right: "service", text: "Hobnail’s own right, which opens every row" };
const ownRows = (who: string): Step => ({ right: "visitor", text: `${who}’s right, which opens ${who}’s rows` });

const STORIES: Record<Case, Story> = {
  invoice: {
    question: "Is this invoice the asker’s?",
    onward: { first: () => everyRow, mended: ownRows },
    lanes: [
      { sender: "wren, on Hobnail’s page", missing: "Nobody asks whose invoice it is", target: "invoice 1041, which is wren’s" },
      { sender: "odile, on Hobnail’s page", missing: "Nobody asks whose invoice it is", target: "invoice 1041, which is wren’s" },
    ],
  },
  payout: {
    question: "Did Hobnail’s own page send it?",
    onward: { first: () => everyRow, mended: ownRows },
    lanes: [
      { sender: "Hobnail’s page in wren’s browser", missing: "Nobody asks which page sent it", target: "where wren’s money goes" },
      { sender: "another site’s page in wren’s browser", missing: "Nobody asks which page sent it", target: "where wren’s money goes" },
    ],
  },
  logo: {
    question: "Do logos come from there?",
    onward: {
      first: () => ({ right: "machine", text: "the machine’s right to connect to anything near it" }),
      mended: () => ({ right: "machine", text: "the machine’s right, for logo hosts only" }),
    },
    lanes: [
      { sender: "odile, on Hobnail’s page", missing: "Nobody asks what the address is", target: "logos.example, open to everyone" },
      { sender: "odile, on Hobnail’s page", missing: "Nobody asks what the address is", target: "the key desk, open to callers inside" },
    ],
  },
};

interface Recorded { who: string; from: string; do: string; status: number; body: string }
export const recorded = (c: Case, v: Version): Recorded[] => (trace as Record<string, Recorded[]>)[`${c}/${v}`];

export function lanes(c: Case, v: Version): Lane[] {
  const story = STORIES[c];
  return recorded(c, v).map((r, i) => ({
    sender: story.lanes[i].sender,
    carried: { right: "visitor", text: `${r.who}’s session` },
    request: r.do,
    check: { question: story.question, missing: story.lanes[i].missing, said: v === "first" ? null : r.status === 200 ? "yes" : "no" },
    onward: story.onward[v](r.who),
    target: story.lanes[i].target,
    status: r.status,
    body: r.body.replace("'", "’"),
  }));
}

export function parse(state: string): { c: Case; v: Version } | null {
  const [c, v] = state.split("/");
  return Object.hasOwn(CASES, c) && Object.hasOwn(VERSIONS, v ?? "") ? { c: c as Case, v: v as Version } : null;
}
