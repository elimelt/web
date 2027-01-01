// What a shell does with a list of redirections, and what the program `both`
// then writes: slots point to open file descriptions, descriptions to files.
// The test compares it with dash on every list of up to three redirections.

export const TERMINAL = "the terminal";
export const NULL = "/dev/null";
/** Slots the drawing has room for. */
export const SLOTS = 5;
export const LINE = 48;

export interface Byte {
  char: string;
  /** The descriptor it was written through, or -1 for what the file held before. */
  by: number;
  /** What stood here and was written over, oldest first. */
  lost: { char: string; by: number }[];
}

export interface Description {
  file: string;
  read: boolean;
  write: boolean;
  append: boolean;
  /** Where the next read or write starts. The terminal keeps none. */
  at: number;
}

export interface State {
  slots: (Description | null)[];
  files: Map<string, Byte[]>;
  /** Files that an open emptied. */
  emptied: string[];
}

export const WRITES = [
  { fd: 1, text: "one\n" },
  { fd: 2, text: "ERROR\n" },
  { fd: 1, text: "two\n" },
];

/** Not a line this shell can run. The message says why. */
export class LineError extends Error {}

type Redirect = { fd: number; op: string; to: string };

export function parse(line: string): Redirect[] {
  let rest = line.replace(/^\s*(\.\/)?both(?=\s|$)/, "").trim();
  const out: Redirect[] = [];
  while (rest) {
    if (/^&>|^>&\s*[a-z/]/i.test(rest)) throw new LineError("That is bash's short form of “>log 2>&1”. Write it out to see its two steps.");
    if (/^[|;&()]/.test(rest)) throw new LineError("Only the redirections of one program are drawn here.");
    const m = /^(\d*)(<>|>>|>&|<&|>\||>|<)\s*([^\s<>|&;()]+)/.exec(rest);
    if (!m) throw new LineError(/^\d*[<>]/.test(rest) ? "The last redirection needs a file name, or & and a number." : `“${rest.split(/\s/)[0].slice(0, 12)}” isn't a redirection.`);
    const [all, left, op, to] = m;
    const fd = left ? Number(left) : op[0] === "<" ? 0 : 1;
    const copy = op.endsWith("&");
    if (copy && !/^(\d+|-)$/.test(to)) throw new LineError(`After ${op} comes the number of a slot, or - to close.`);
    if (fd >= SLOTS || (copy && Number(to) >= SLOTS)) throw new LineError(`The drawing has slots 0 to ${SLOTS - 1}.`);
    if (!copy && to !== NULL && !/^[\w.-]{1,8}$/.test(to)) throw new LineError("File names here are up to eight letters, or /dev/null.");
    out.push({ fd, op: op === ">|" ? ">" : op, to });
    rest = rest.slice(all.length).trim();
  }
  return out;
}

const old = (text: string): Byte[] => [...text].map((char) => ({ char, by: -1, lost: [] }));

/** The state once the shell has made the redirections, from left to right. */
export function redirect(list: Redirect[]): State {
  const terminal: Description = { file: TERMINAL, read: true, write: true, append: true, at: 0 };
  const s: State = { slots: [terminal, terminal, terminal, null, null], files: new Map([["log", old("old\n")], [TERMINAL, []]]), emptied: [] };
  for (const { fd, op, to } of list) {
    if (op.endsWith("&")) {
      if (to === "-") {
        s.slots[fd] = null;
        continue;
      }
      const from = s.slots[Number(to)];
      if (!from) throw new LineError(`Slot ${to} is empty, so the shell gives up and never starts the program.`);
      s.slots[fd] = from;
      continue;
    }
    if (!s.files.has(to)) {
      if (op === "<" && to !== NULL) throw new LineError(`There is no file ${to} to read, so the shell never starts the program.`);
      s.files.set(to, []);
    }
    if (op === ">" && to !== NULL) {
      if (s.files.get(to)!.length) s.emptied.push(to);
      s.files.set(to, []);
    }
    s.slots[fd] = { file: to, read: op[0] === "<", write: op !== "<", append: op === ">>", at: 0 };
  }
  return s;
}

/** Why a write through this slot fails, or null. */
export const refused = (d: Description | null): string | null => (!d ? "empty" : d.write ? null : "opened for reading only");

export function write(s: State, fd: number, text: string): void {
  const d = s.slots[fd];
  if (!d || refused(d) || d.file === NULL) return;
  const bytes = s.files.get(d.file)!;
  if (d.append) d.at = bytes.length;
  for (const char of text) {
    const was = bytes[d.at];
    bytes[d.at++] = { char, by: fd, lost: was ? [...was.lost, { char: was.char, by: was.by }] : [] };
  }
}

/** The state after the shell and the first `steps` of the three writes. */
export function run(line: string, steps = WRITES.length): State {
  const s = redirect(parse(line));
  for (const { fd, text } of WRITES.slice(0, steps)) write(s, fd, text);
  return s;
}

export const text = (bytes: Byte[]): string => bytes.map((b) => b.char).join("");

/** How all three words got into log: through one description, with append, or not. */
export function answer(s: State): "shared" | "append" | null {
  const log = text(s.files.get("log")!);
  if (!["one\n", "ERROR\n", "two\n"].every((w) => log.includes(w))) return null;
  return s.slots[1] === s.slots[2] ? "shared" : "append";
}
