// The recorded runs of the exercise, and what each step's row says about them.
import run1 from "../../../../../../../content/systems/security/red-and-blue/purple-team-exercise-experiments/run-1.json" with { type: "json" };
import run2 from "../../../../../../../content/systems/security/red-and-blue/purple-team-exercise-experiments/run-2.json" with { type: "json" };
import run3 from "../../../../../../../content/systems/security/red-and-blue/purple-team-exercise-experiments/run-3.json" with { type: "json" };

export interface Step {
  step: number;
  what: string;
  /** Seconds from the start of the step at which red did something. */
  acts: number[];
  stopped: boolean;
  got: string;
  /** Seconds from the start of the step, and what the line says. */
  lines: [number, string][];
  first: Record<string, unknown> | null;
  last: Record<string, unknown> | null;
  alerts: { rule: string; after: number }[];
}
export const RUNS: Step[][] = [run1, run2, run3].map((r) => r.steps as unknown as Step[]);
export const COUNT = RUNS[0].length;

/** The end of every strip, in seconds: later than anything recorded that is drawn. */
export const SPAN = 8;

export const refused = (event: string): boolean => /refused|held/.test(event);

/** What a cell says in words, so that nothing hangs on the drawing. */
export function verdict(s: Step): { stopped: boolean; lines: string; alarm: string } {
  const n = s.lines.length;
  return {
    stopped: s.stopped,
    lines: n === 0 ? "no line" : n === 1 ? "1 line" : `${n} lines`,
    alarm: s.alerts.length ? `alarm after ${s.alerts[0].after.toFixed(1)} s` : "no alarm",
  };
}

export const RULES: Record<string, string> = {
  guessing: "ten lines that say wrong password, for one account, in a minute",
  guessing_held: "ten wrong or refused tries for one account in a minute",
  decoy: "any read of the decoy",
  new_hour: "a login at an hour that is new for this person",
  much_copied: "20 MB read by one person in a minute",
  settings: "any change to the settings",
  call_refused: "any call that was refused",
};

/** What was changed between the runs because of this step, and what is left. */
export const CHANGED: string[] = [
  "After five wrong passwords the server refuses every try for that account for a minute, which also lets anybody shut a colleague out. The rule still counted lines that say wrong password, and now there were only five. For the third run it counts refused tries too.",
  "A new rule compares the hour of a login with the hours at which this person has signed in before.",
  "Nothing. One refused page is mostly a mistyped address, so the line is enough.",
  "The file became a decoy. Nobody needs it, so a single read is reason to ring.",
  "The server now writes a line whenever its settings change, and a rule rings on that line. Who can write the file is unchanged.",
  "The server may open connections only to the ports it was given when it started, and a refused call leaves a line.",
  "The first rule looked for one large file. The new one adds up what a person reads in a minute. It rang after the last file had gone.",
  "The line about changed settings is written even if the change is to switch the log off. The read itself, the second dot, is still on no record.",
];
