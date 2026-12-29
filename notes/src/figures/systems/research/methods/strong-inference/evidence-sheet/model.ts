// A stall, five explanations, six experiments. Each explanation says what
// every experiment would show; a recorded result strikes those it contradicts.

export type Outcome = "44 ms" | "132 ms" | "fast" | "0" | "200";

export interface Experiment {
  id: string;
  name: string;
  /** The recorded result, as an outcome the explanations could have predicted. */
  found: Outcome;
  /** The same result as it was read off. */
  shown: string;
}

/** From strong-inference-experiments: nagle_time.txt for times, nagle_counts.json for the count. */
export const EXPERIMENTS: Experiment[] = [
  { id: "again", name: "Send 600 more requests, as they are", found: "44 ms", shown: "44 ms" },
  { id: "resent", name: "Count segments sent again in 200 requests", found: "0", shown: "0" },
  { id: "quickack", name: "Have the server’s kernel acknowledge at once", found: "fast", shown: "0.03 ms" },
  { id: "four", name: "Send four writes of 50 bytes", found: "44 ms", shown: "44 ms" },
  { id: "one", name: "Send both halves in one write", found: "fast", shown: "0.03 ms" },
  { id: "nodelay", name: "Have the client’s kernel send at once", found: "fast", shown: "0.03 ms" },
];

export interface Rival {
  id: string;
  name: string;
  claim: string;
  predicts: Record<string, Outcome>;
}

const rival = (id: string, claim: string, again: Outcome, resent: Outcome, quickack: Outcome, four: Outcome, one: Outcome, nodelay: Outcome): Rival => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  claim,
  predicts: { again, resent, quickack, four, one, nodelay },
});

export const RIVALS: Rival[] = [
  rival("server", "The server program takes 44 ms to work out its answer.", "44 ms", "0", "44 ms", "44 ms", "44 ms", "44 ms"),
  rival("pause", "The client program pauses for 44 ms between one write and the next.", "44 ms", "0", "44 ms", "132 ms", "fast", "44 ms"),
  rival("loss", "One segment of every request is lost, and sent again 44 ms later.", "44 ms", "200", "44 ms", "44 ms", "44 ms", "44 ms"),
  rival("timer", "The client’s kernel keeps any small write for 44 ms, in case more follows.", "44 ms", "0", "44 ms", "44 ms", "44 ms", "fast"),
  rival("ack", "The client’s kernel keeps the second write until the first is acknowledged, and the server’s kernel is 44 ms late to acknowledge.", "44 ms", "0", "fast", "44 ms", "fast", "fast"),
];

const found = (id: string): Outcome => EXPERIMENTS.find((e) => e.id === id)!.found;

/** Which of these explanations a set of experiments contradicts. */
export const struck = (rivals: Rival[], run: Iterable<string>): Set<string> => {
  const ids = [...run];
  return new Set(rivals.filter((r) => ids.some((e) => r.predicts[e] !== found(e))).map((r) => r.id));
};

/** How many of the explanations left would go, for each result that one of them predicts. Fewest first. */
export function worth(left: Rival[], experiment: string): number[] {
  const outcomes = new Set(left.map((r) => r.predicts[experiment]));
  return [...outcomes].map((o) => left.filter((r) => r.predicts[experiment] !== o).length).sort((a, b) => a - b);
}

export interface Sheet {
  run: Set<string>;
  /** Show what each experiment is worth. */
  count: boolean;
  /** Explanations the reader hasn't thought of. */
  missing: Set<string>;
}

export const start = (): Sheet => ({ run: new Set(["again"]), count: false, missing: new Set() });

/** "count", "one nodelay", "without-ack one": words a phrase in the text can use. */
export function parse(state: string): Sheet {
  const s = start();
  for (const word of state.split(" ")) {
    if (word === "count") s.count = true;
    else if (word.startsWith("without-")) s.missing.add(word.slice(8));
    else if (EXPERIMENTS.some((e) => e.id === word)) s.run.add(word);
    else throw new Error(`no experiment ${word}`);
  }
  if (s.run.size > 1) s.count = true;
  return s;
}
