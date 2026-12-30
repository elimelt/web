// The calls the filters are tried on, with the bytes the kernel recorded for
// each, and the filters the text asks for.
import calls from "../../../../../../content/systems/security/seccomp-experiments/calls.json" with { type: "json" };
import { alwaysAllowed, assemble, run, unhex, verdict, type Program } from "./filter.ts";

/** Our record of each call, and how it is written in C. */
export const CALLS: { key: keyof typeof calls; text: string; by?: string }[] = [
  { key: "read", text: "read(3, buf, 64)" },
  { key: "write", text: "write(1, buf, 3)" },
  { key: "fstat", text: "fstat(3, &st)" },
  { key: "exit_group", text: "exit_group(0)" },
  { key: "openat/notes/r", text: 'openat(AT_FDCWD, "notes.txt", O_RDONLY)' },
  { key: "x32 openat", text: "the same openat", by: "x32" },
  { key: "int80/notes/r", text: 'open("notes.txt", O_RDONLY)', by: "int 0x80" },
  { key: "socket/inet", text: "socket(AF_INET, …)" },
  { key: "socket/alg", text: "socket(AF_ALG, …)" },
  { key: "socket/alg high", text: "socket(AF_ALG + (1L << 32), …)" },
];

const lines = (...l: string[]): string => l.join("\n");

const ARCH = ["        ld arch", "        jne x86_64, bad"];
const FILES = ["        jeq read, good", "        jeq write, good", "        jeq fstat, good", "        jeq exit_group, good"];

export const FILTERS = {
  numbers: lines("        ld nr", ...FILES, "bad:    ret ERRNO(EPERM)", "good:   ret ALLOW"),
  arch: lines(...ARCH, "        ld nr", ...FILES, "bad:    ret ERRNO(EPERM)", "good:   ret ALLOW"),
  deny: lines(
    ...ARCH,
    "        ld nr",
    "        jeq openat, bad",
    "        jne socket, good",
    "        ld args[0]+4     ; upper half",
    "        jne 0, good",
    "        ld args[0]       ; lower half",
    "        jne AF_ALG, good",
    "bad:    ret ERRNO(EPERM)",
    "good:   ret ALLOW",
  ),
  family: lines(...ARCH, "        ld nr", ...FILES, "        jne socket, bad", "        ld args[0]", "        jeq AF_INET, good", "bad:    ret ERRNO(EPERM)", "good:   ret ALLOW"),
};
export type FilterName = keyof typeof FILTERS;

export interface Row { text: string; by?: string; nr: number; verdict: string; ok: boolean; cost: string; }

export const RECORDS = CALLS.map((c) => unhex(calls[c.key]));

export function trial(source: string): { program: Program; rows: Row[] } {
  const program = assemble(source);
  const rows = CALLS.map((c, i) => {
    const nr = new DataView(RECORDS[i].buffer).getUint32(0, true);
    if (program.error) return { text: c.text, by: c.by, nr, verdict: "", ok: false, cost: "" };
    const { answer, path } = run(program.insns, RECORDS[i]);
    const v = verdict(answer);
    return { text: c.text, by: c.by, nr, verdict: v, ok: v.startsWith("allowed"), cost: alwaysAllowed(program.insns, RECORDS[i]) ? "skipped" : String(path.length) };
  });
  return { program, rows };
}
