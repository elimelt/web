// The first recorded run of the note's two models on Python code, as pieces
// of text: who supplied each token, and which guess it replaced.

import data from "../../../../../../content/ml/serving-systems/speculative-decoding/trace.json" with { type: "json" };

export interface Piece {
  text: string;
  /** A guess of the draft that the target kept, or the target's own word. */
  by: "draft" | "target";
  /** The rejected guess that stood here. */
  instead?: string;
}

const run = data.code;
const word = (id: number): string => (run.pieces as Record<string, string>)[id];
export const rounds = run.rounds;

export const pieces: Piece[] = rounds.flatMap((r) =>
  r.emitted.map((id, i): Piece =>
    i < r.accepted ? { text: word(id), by: "draft" } : { text: word(id), by: "target", instead: i < r.drafted.length ? word(r.drafted[i]) : undefined },
  ),
);

/** The last three lines of the prompt. The first piece continues the third. */
export const before = run.prompt.map(word).join("").split("\n").slice(-3).join("\n");
