// The 64 bytes a filter is given for a call, as the kernel recorded them, and
// which of them change from one call to the next.
import calls from "../../../../../../content/systems/security/seccomp-experiments/calls.json" with { type: "json" };

/** A call is a door (which call, through which entry) and what the reader picks in it. */
export interface Part { was: string; name: string; options: [id: string, text: string][] }
export interface Door { id: string; tab: string; code: (string | Part)[]; notes: string[] }

const file: Part = { was: "file", name: "file name", options: [["notes", '"notes.txt"'], ["shadow", '"/etc/shadow"']] };
const mode: Part = { was: "mode", name: "flag", options: [["r", "O_RDONLY"], ["w", "O_WRONLY"]] };
const how: Part = { ...mode, options: [["r", "{ O_RDONLY }"], ["w", "{ O_WRONLY }"]] };

export const DOORS: Record<string, Door> = {
  openat: { id: "openat", tab: "openat", code: ["openat(AT_FDCWD, ", file, ", ", mode, ")"], notes: ["AT_FDCWD, −100", "address of the name", "the flags"] },
  openat2: { id: "openat2", tab: "openat2", code: ["openat2(AT_FDCWD, ", file, ", &", how, ", 24)"], notes: ["AT_FDCWD, −100", "address of the name", "address of a struct", "its size"] },
  int80: { id: "int80", tab: "open, 32-bit", code: ["open(", file, ", ", mode, ")"], notes: ["address of the name", "the flags"] },
  socket: {
    id: "socket", tab: "socket",
    code: ["socket(", { was: "family", name: "family", options: [["inet", "AF_INET"], ["alg", "AF_ALG"]] }, ", …, 0)"], notes: ["the family", "the type"],
  },
  connect: {
    id: "connect", tab: "connect",
    code: ["connect(3, &", { was: "peer", name: "address", options: [["a", "{ 192.0.2.1 }"], ["b", "{ 198.51.100.7 }"]] }, ", 16)"], notes: ["the socket", "address of a struct", "its size"],
  },
  clone: {
    id: "clone", tab: "clone",
    code: ["clone(", { was: "ns", name: "flags", options: [["plain", "SIGCHLD"], ["user", "SIGCHLD | CLONE_NEWUSER"]] }, ", 0, …)"], notes: ["the flags"],
  },
  clone3: {
    id: "clone3", tab: "clone3",
    code: ["clone3(&", { was: "ns", name: "flags", options: [["plain", "{ SIGCHLD }"], ["user", "{ SIGCHLD, CLONE_NEWUSER }"]] }, ", 88)"], notes: ["address of a struct", "its size"],
  },
};

export const NUMBERS: Record<string, string> = { openat: "openat", openat2: "openat2", int80: "open, in this table", socket: "socket", connect: "connect", clone: "clone", clone3: "clone3" };

/** A state is "openat/notes/r". */
export const partsOf = (door: Door): Part[] => door.code.filter((c): c is Part => typeof c !== "string");
export const valid = (state: string): boolean => {
  const [d, ...picks] = state.split("/");
  const parts = DOORS[d] ? partsOf(DOORS[d]) : [];
  return parts.length > 0 && parts.length === picks.length && parts.every((p, i) => p.options.some(([id]) => id === picks[i]));
};

export const bytes = (state: string): number[] => (calls[state as keyof typeof calls].match(/../g) ?? []).map((b) => parseInt(b, 16));

export const changed = (a: string, b: string): boolean[] => {
  const was = bytes(a);
  return bytes(b).map((x, i) => x !== was[i]);
};

/** The state after choosing the next option of one part. */
export function next(state: string, part: number): string {
  const [d, ...picks] = state.split("/");
  const { options } = partsOf(DOORS[d])[part];
  picks[part] = options[(options.findIndex(([id]) => id === picks[part]) + 1) % options.length][0];
  return [d, ...picks].join("/");
}

/** The state behind another door, keeping what the two have in common. */
export function through(state: string, door: string): string {
  const [d, ...picks] = state.split("/");
  const had = partsOf(DOORS[d]).map((p) => p.was);
  return [door, ...partsOf(DOORS[door]).map((p) => picks[had.indexOf(p.was)] ?? p.options[0][0])].join("/");
}

/** The same change seen behind another door. If nothing of it carries over, the last part changes. */
export function carry(was: string, now: string, door: string): [was: string, now: string] {
  const a = through(was, door);
  const b = through(now, door);
  return [a, a === b ? next(b, partsOf(DOORS[door]).length - 1) : b];
}

export const code = (state: string): string => {
  const [d, ...picks] = state.split("/");
  let i = 0;
  return DOORS[d].code.map((c) => (typeof c === "string" ? c : c.options.find(([id]) => id === picks[i])![1] + (i++, ""))).join("");
};
