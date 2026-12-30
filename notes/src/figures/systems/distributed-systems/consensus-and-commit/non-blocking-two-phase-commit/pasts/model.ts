// What may the survivors of a commit protocol decide? A state is what four
// machines have on record: coordinator K, then databases A, B, C. Every state
// the rules reach is a past that may have happened. The rules are those of
// survivors.py, and the tests compare the two on every set of memories.

export type Record = "ask" | "new" | "yes" | "ready" | "commit" | "abort";
export type Proto = "2pc" | "3pc";
export type State = [Record, Record, Record, Record];
/** What A, B and C remember; null for a machine that is silent. */
export type Known = [Record | null, Record | null, Record | null];
export type Choice = "commit" | "abort";

type Rule = [who: "K" | "db", now: Record, next: Record, when: (s: State, up: number[]) => boolean];

const always = () => true;
const allYes = (s: State) => !s.slice(1).some((r) => r === "new" || r === "abort");
const K = (...records: Record[]) => (s: State) => records.includes(s[0]);

const RULES: { [p in Proto]: Rule[] } = {
  "2pc": [
    ["K", "ask", "commit", allYes],
    ["K", "ask", "abort", always],
    ["db", "new", "yes", always],
    ["db", "new", "abort", always],
    ["db", "yes", "commit", K("commit")],
    ["db", "yes", "abort", K("abort")],
  ],
  "3pc": [
    ["K", "ask", "ready", allYes],
    ["K", "ready", "commit", (s, up) => up.every((i) => s[i] === "ready")],
    ["K", "ask", "abort", always],
    ["db", "new", "yes", always],
    ["db", "new", "abort", always],
    ["db", "yes", "ready", K("ready", "commit")],
    ["db", "ready", "commit", K("commit")],
    ["db", "yes", "abort", K("abort")],
  ],
};

export function pasts(proto: Proto, up: number[]): State[] {
  const first: State = ["ask", "new", "new", "new"];
  const seen = new Set([first.join()]);
  const all = [first];
  for (const s of all) {
    s.forEach((record, i) => {
      for (const [who, now, next, when] of RULES[proto]) {
        if (now !== record || who !== (i ? "db" : "K") || !when(s, up)) continue;
        const t = s.with(i, next) as State;
        if (seen.has(t.join())) continue;
        seen.add(t.join());
        all.push(t);
      }
    });
  }
  return all;
}

/** What a past asks of the survivors: the same as whoever decided, or never to commit if a yes is missing. */
export function demand(s: State): Choice | "either" {
  if (s.includes("commit")) return "commit";
  return s.includes("abort") || s.includes("new") ? "abort" : "either";
}

export interface Answer {
  /** The pasts that fit what the survivors remember. */
  fits: State[];
  may: Choice[];
}

export function answer(proto: Proto, known: Known): Answer {
  const up = [1, 2, 3].filter((i) => known[i - 1] !== null);
  const fits = pasts(proto, up).filter((s) => up.every((i) => s[i] === known[i - 1]));
  const asked = fits.map(demand);
  const may = (["abort", "commit"] as Choice[]).filter((c) => asked.every((d) => d === c || d === "either"));
  return { fits, may: fits.length ? may : [] };
}
