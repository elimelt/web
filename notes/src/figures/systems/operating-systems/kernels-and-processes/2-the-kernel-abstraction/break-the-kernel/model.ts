// The small kernel's source, cut into the pieces the figure shows, and what
// each recorded boot printed. Nothing here decides an outcome: runs.tsv does.

export const DEFENCES = ["STACK", "FLAGS", "BOUNDS", "POINTER", "REGS"] as const;
export type Defence = (typeof DEFENCES)[number];

export const NAMES: Record<Defence, string> = {
  STACK: "switch to the kernel's own stack",
  FLAGS: "clear these flags on every system call",
  BOUNDS: "check the call number",
  POINTER: "check the address and length",
  REGS: "restore the program's registers",
};

export const PROGRAMS = [
  "point rsp at admin",
  "the same, with single-stepping on",
  "pass a call number past the table",
  "pass the key's address to write",
  "read what the call left in r8",
];

/** Bit i set: defence i is in the kernel. */
export const ALL = 31;
export const bit = (d: Defence): number => 1 << DEFENCES.indexOf(d);
export const has = (mask: number, d: Defence): boolean => (mask & bit(d)) !== 0;

export interface Block {
  /** Lines under an #ifdef belong to a defence; `instead` is its #else. */
  defence?: Defence;
  lines: string[];
  instead: string[];
}
export interface Section {
  title: string;
  blocks: Block[];
}

function blocks(lines: string[]): Block[] {
  const out: Block[] = [];
  let open: Block | null = null;
  let other = false;
  for (const line of lines) {
    const start = /^#ifdef (\w+)/.exec(line);
    if (start) {
      open = { defence: start[1] as Defence, lines: [], instead: [] };
      other = false;
      out.push(open);
    } else if (line.startsWith("#else")) other = true;
    else if (line.startsWith("#endif")) open = null;
    else if (open) (other ? open.instead : open.lines).push(line);
    else {
      const last = out.at(-1);
      if (last && !last.defence) last.lines.push(line);
      else out.push({ lines: [line], instead: [] });
    }
  }
  return out;
}

/** The lines from the first that starts with `from` up to, not including, `to`. */
function cut(source: string[], from: string, to: string): string[] {
  const a = source.findIndex((l) => l.startsWith(from));
  const b = source.findIndex((l, i) => i > a && l.startsWith(to));
  if (a < 0 || b < 0) throw new Error(`kernel.S has no ${from} … ${to}`);
  return source.slice(a, b);
}

export function sections(kernel: string): Section[] {
  const s = kernel.split("\n");
  return [
    { title: "Once, at boot", blocks: blocks(cut(s, "  mov $0xC0000084", "  mov $user, %ecx")) },
    { title: "At every system call", blocks: blocks(cut(s, "entry:", "bad:")) },
    { title: "Inside write(address, length)", blocks: blocks([...cut(s, "sys_write:", "  mov $0x3f8"), "  ⋮", ...cut(s, "  mov (%rdi), %al", "  inc %rdi"), "  ⋮"]) },
  ];
}

/** The attacking part of program n, 1 to 5. */
export function program(kernel: string, n: number): string[] {
  const s = kernel.split("\n");
  return cut(s, `#elif ATTACK == ${n}`.replace("#elif ATTACK == 1", "#if ATTACK == 1"), n === 5 ? "#else" : `#elif ATTACK == ${n + 1}`).slice(1);
}

/** runs[mask][n]: what the kernel printed while program n ran. */
export function runs(tsv: string): string[][] {
  const out: string[][] = Array.from({ length: 32 }, () => []);
  for (const line of tsv.trimEnd().split("\n")) {
    const [mask, n, serial] = line.split("\t");
    out[Number(mask)][Number(n)] = serial.trim();
  }
  return out;
}

export interface Outcome {
  won: boolean;
  /** What it got, in a few words. */
  got: string;
}

export function outcome(serial: string): Outcome {
  const admin = /admin=([0-9a-f]{16})$/.exec(serial);
  if (!admin) throw new Error(`the kernel did not finish: ${serial}`);
  if (serial.startsWith("hunter2!")) return { won: true, got: "reads the key" };
  const value = admin[1].replace(/^0+/, "");
  return value ? { won: true, got: `admin = 0x${value}` } : { won: false, got: "stopped" };
}

/** Why program n ended as it did. The tests hold each to the recorded outcome. */
export function why(n: number, mask: number): string {
  const stack = has(mask, "STACK");
  if (n === 1)
    return stack
      ? "The four pushes land on the kernel's own stack."
      : "The kernel's first push writes the return address, `0x20000b`, over `admin`.";
  if (n === 2) {
    if (!stack) return "The kernel's second push writes the program's flags, `0x102`, over `admin`.";
    return has(mask, "FLAGS")
      ? "The single-step flag is cleared on the way in, so no trap comes before the switch of stacks."
      : "The trap comes before the kernel's first instruction. The processor pushes five words where `rsp` still points, and one of them, `0x10`, falls on `admin`.";
  }
  if (n === 3)
    return has(mask, "BOUNDS")
      ? "The number is far above 2, so the call returns an error."
      : "The kernel reads its “table entry” from the program's memory and calls it. The program's function sets `admin` to 1, in kernel mode.";
  if (n === 4)
    return has(mask, "POINTER")
      ? "The key lies below `0x200000`, where the program's memory starts, so write returns an error."
      : "The kernel can read the key, and prints it for the program.";
  return has(mask, "REGS")
    ? "`r8` holds the value it had before the call."
    : "The kernel loaded the key into `r8` during the call and left it there.";
}

export interface State {
  mask: number;
  program: number;
}

/** "-FLAGS 2": every defence but that one, and the second program. */
export function parse(state: string): State {
  let mask = ALL;
  let n = 1;
  for (const word of state.split(/\s+/).filter(Boolean)) {
    if (/^[1-5]$/.test(word)) n = Number(word);
    else {
      const d = word.replace(/^-/, "") as Defence;
      if (!word.startsWith("-") || !DEFENCES.includes(d)) throw new Error(`unknown state ${word}`);
      mask &= ~bit(d);
    }
  }
  return { mask, program: n };
}
