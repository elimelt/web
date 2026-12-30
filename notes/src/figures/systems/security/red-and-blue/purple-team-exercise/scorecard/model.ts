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

/** The steps as the table in the note numbers them; `what` holds the script's own names. */
export const LABELS: string[] = [
  "1. Ten wrong passwords",
  "2. Correct password at 02:40",
  "3. Administrators' page",
  "4. File of old passwords",
  "5. Job added to settings",
  "6. Connections by the job",
  "7. Copy of 36 MB",
  "8. Read with the log off",
];

/** The recorded result of a step, in the note's words. */
const RESULTS: Record<string, string> = {
  "turned away": "refused",
  "read it": "file read",
  "the server took it up": "settings applied",
};
export const result = (s: Step): string => RESULTS[s.got] ?? s.got.replace("were checked", "passwords checked");

export const RULES: Record<string, string> = {
  guessing: "ten “wrong password” lines for one account in a minute",
  guessing_held: "ten wrong or refused attempts on one account in a minute",
  decoy: "any read of the decoy file",
  new_hour: "a login at an hour that is new for this user",
  much_copied: "20 MB read by one user in a minute",
  settings: "any change to the settings",
  call_refused: "any refused connection",
};

/** What was changed between the runs because of this step, and what is left. */
export const CHANGED: string[] = [
  "After five wrong passwords the server refuses every attempt on that account for a minute. This also lets anyone lock the owner out. The rule still counted only “wrong password” lines, of which there were now five. For the third run it counts refused attempts too.",
  "A new rule compares the hour of a login with the hours at which this user has logged in before.",
  "No change. Most refused requests are mistyped addresses, so the log line is sufficient.",
  "The file became a decoy. Nobody needs it, so a single read raises an alarm.",
  "The server now logs every change to its settings, and a rule raises an alarm on that line. Write access to the file is unchanged.",
  "The server opens connections only to the ports it was given at startup, and logs each refused connection.",
  "The first rule looked for one large file. The new rule adds up what a user reads in a minute. Its alarm came after the last file had been copied.",
  "The change of settings is logged even when it switches the log off. The read itself, the second dot, is still not logged.",
];
