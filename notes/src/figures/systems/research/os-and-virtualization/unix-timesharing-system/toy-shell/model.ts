// One session with the shell in the editor: the lines typed so far, run again
// from the start whenever the code changes, and seven lines that show what
// the shell can do.

import { CError, compile, type Program } from "./cc.ts";
import { type Proc, type Report, Unix } from "./unix.ts";
import { FILES } from "./versions.ts";

export interface Session {
  screen: string;
  /** The last line typed, or null before the first. */
  last: string | null;
  report: Report;
  halted: string;
  /** The shell itself has ended, by a return or a fault. */
  dead: boolean;
  tape: string;
  procs: Proc[];
  /** Lines of the source that the shell ran for the last line, and that its new processes ran. */
  shell: Set<number>;
  child: Set<number>;
}

export function play(prog: Program, lines: string[]): Session {
  const u = new Unix(prog, FILES);
  let report: Report = { prompt: 0, running: [], stuck: "" };
  for (const l of lines) report = u.type(l);
  const child = new Set<number>();
  for (const p of u.procs) if (p !== u.shell) for (const l of p.lines) child.add(l);
  return { screen: u.screen, last: lines.at(-1) ?? null, report, halted: u.halted, dead: u.shell.state !== "run", tape: u.tape, procs: u.procs.filter((p) => p.calls.length), shell: u.shell.lines, child };
}

export interface Feature { line: string; ok: (u: Unix, r: Report, out: string) => boolean }
export const FEATURES: Feature[] = [
  { line: "ls", ok: (_u, _r, out) => out === "cmds\nnames\nsrc\n% " },
  { line: "ls >there", ok: (u, _r, out) => out === "% " && u.file("there") === "cmds\nnames\nsrc\nthere\n" },
  { line: "wc -l <names", ok: (_u, _r, out) => out === "5\n% " },
  { line: "sleep 5 &", ok: (_u, r, out) => r.prompt === 0 && r.running.join() === "sleep" && out === "% " },
  { line: "sh <cmds", ok: (_u, _r, out) => out === "% ritchie\nthompson\nmcilroy\nossanna\nmorris\n% ls.c\nsh.c\n% % " },
  { line: "cd src", ok: (u, _r, out) => out === "% " && u.path(u.shell.cwd) === "/usr/ken/src" },
  { line: "ls | sort -r", ok: (_u, _r, out) => out === "src\nnames\ncmds\n% " },
];

/** Which of the seven lines work, each typed to a fresh machine. */
export const can = (prog: Program): boolean[] =>
  FEATURES.map((f) => {
    const u = new Unix(prog, FILES);
    const was = u.screen.length;
    const r = u.type(f.line);
    return !u.halted && u.shell.state === "run" && !r.stuck && f.ok(u, r, u.screen.slice(was + f.line.length + 1));
  });

export type Built = { prog: Program; error: null } | { prog: null; error: { line: number; message: string } };
export function build(source: string): Built {
  if (source.length > 20_000) return { prog: null, error: { line: 1, message: "the code is longer than the 20,000 characters allowed" } };
  try {
    return { prog: compile(source), error: null };
  } catch (e) {
    if (e instanceof CError) return { prog: null, error: { line: e.line, message: e.message } };
    // Brackets nested thousands deep.
    if (e instanceof RangeError) return { prog: null, error: { line: 1, message: "this is nested too deeply" } };
    throw e;
  }
}
