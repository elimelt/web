// A test failed once and is one of two things: broken by the change, so that it
// fails every run, or flaky. A flaky failure has a cause that is either the
// machine's (then every run on that machine fails) or not (then each run fails
// with chance `again`, on whatever machine).

export interface Setup {
  /** Share of new failures that are flaky, before any rerun. */
  flaky: number;
  /** Chance that a flaky test fails a run on a machine with nothing wrong. */
  again: number;
  /** Share of flaky failures where the machine is at fault. */
  shared: number;
}

export type Piece = "same1" | "same2" | "same3" | "other" | "branch";
export const PIECES: { id: Piece; text: string }[] = [
  { id: "same1", text: "Rerun fails" },
  { id: "same2", text: "Second rerun fails" },
  { id: "same3", text: "Third rerun fails" },
  { id: "other", text: "Rerun elsewhere fails" },
  { id: "branch", text: "Fails on a branch without your change" },
];

export const START: Setup = { flaky: 0.84, again: 0.1, shared: 0.2 };
export const SHOWN: Piece[] = ["same1", "same2", "same3"];

/** Google's share of flaky results among all runs: how often some branch fails a test that your change broke. */
const ELSEWHERE = 0.015;

export interface Step {
  piece: Piece;
  /** How many times likelier this piece is if the change broke the test, given the pieces before it. */
  ratio: number;
  /** Odds that the change broke it, before and after. */
  from: number;
  to: number;
}

export function weigh(setup: Setup, seen: Piece[]): { steps: Step[]; odds: number } {
  let odds = (1 - setup.flaky) / setup.flaky;
  // Belief about the machine, given that the test is flaky. It moves with every rerun.
  let machine = setup.shared;
  const steps = PIECES.filter(({ id }) => seen.includes(id)).map(({ id }) => {
    const ifMachine = id.startsWith("same") ? 1 : setup.again;
    const ifFlaky = machine * ifMachine + (1 - machine) * setup.again;
    machine = (machine * ifMachine) / ifFlaky;
    const ratio = (id === "branch" ? ELSEWHERE : 1) / ifFlaky;
    const from = odds;
    odds *= ratio;
    return { piece: id, ratio, from, to: odds };
  });
  return { steps, odds };
}
