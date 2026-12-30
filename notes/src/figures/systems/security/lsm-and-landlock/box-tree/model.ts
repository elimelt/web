// What a script could do, and what it said, under each of 2,592 Landlock policies: every run was recorded (sweep.py).
// What a folder's rule covers is worked out here, and the test holds that against the recordings.
import sweep from "../../../../../../content/systems/security/lsm-and-landlock-experiments/sweep.json" with { type: "json" };

/** A policy is one letter for each folder, in the order of `folders`: "-" no rule, "r" read, "w" read and write. */
export type Right = "-" | "r" | "w";
export const folders: string[] = sweep.folders;
export const choices: string[] = sweep.choices;

export const valid = (p: string): boolean => p.length === folders.length && [...p].every((c, i) => choices[i].includes(c));

const at = (p: string): number => [...p].reduce((n, c, i) => n * choices[i].length + choices[i].indexOf(c), 0);

export interface Run { exit: number; report: string | null; says: string[]; key: boolean; data: boolean }
export function run(p: string): Run {
  if (!valid(p)) throw new Error(`no such policy: ${p}`);
  const i = at(p);
  return { ...sweep.kinds[Number(sweep.came[i])], key: sweep.key[i] === "y", data: sweep.data[i] === "y" };
}

/** Rules add up from the file to the root: any one on the way that grants a right is enough. */
export function may(p: string, path: string): Right {
  let got: Right = "-";
  folders.forEach((f, i) => {
    const above = f === "/" || path === f || path.startsWith(`${f}/`);
    if (above && p[i] !== "-" && got !== "w") got = p[i] as Right;
  });
  return got;
}

export const press = (p: string, i: number): string => {
  const c = choices[i];
  return p.slice(0, i) + c[(c.indexOf(p[i]) + 1) % c.length] + p.slice(i + 1);
};

export const grants = (p: string): string[] => folders.flatMap((f, i) => (p[i] === "-" ? [] : [`${p[i] === "w" ? "rw" : "r"}:${f}`]));

export function every(): string[] {
  return choices.reduce<string[]>((all, c) => all.flatMap((p) => [...c].map((x) => p + x)), [""]);
}
