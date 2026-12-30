// A classic BPF assembler and interpreter for seccomp filters: the syntax of
// the kernel's bpf_asm, with names allowed where it wants numbers.

export interface Insn { code: number; jt: number; jf: number; k: number }
export interface Program { insns: Insn[]; lines: number[]; error?: { line: number; text: string } }

const ALLOW = 0x7fff0000;
const NATIVE = 0xc000003e;
const I386 = 0x40000003;
/** Linux 7.4 keeps a bit for each number up to 472 in either table. x32 numbers are far above. */
const NUMBERS = 473;

const NAMES: Record<string, number> = {
  x86_64: NATIVE, i386: I386, af_unix: 1, af_inet: 2, af_inet6: 10, af_alg: 38, af_vsock: 40, x32_bit: 0x40000000,
  read: 0, write: 1, open: 2, close: 3, stat: 4, fstat: 5, lstat: 6, poll: 7, lseek: 8, mmap: 9, mprotect: 10, munmap: 11, brk: 12, rt_sigaction: 13, rt_sigprocmask: 14, rt_sigreturn: 15, ioctl: 16, getpid: 39, socket: 41, connect: 42, sendto: 44, recvfrom: 45, clone: 56, fork: 57, vfork: 58, execve: 59, exit: 60, kill: 62, ptrace: 101, prctl: 157, mount: 165, futex: 202, exit_group: 231, openat: 257, seccomp: 317, bpf: 321, execveat: 322, io_uring_setup: 425, clone3: 435, openat2: 437,
};
const ERRNO: Record<string, number> = { EPERM: 1, EACCES: 13, EINVAL: 22, ENOSYS: 38 };
const ACTIONS: Record<string, number> = { allow: ALLOW, kill: 0x80000000, kill_process: 0x80000000, kill_thread: 0, trap: 0x30000, log: 0x7ffc0000 };
const JUMPS: Record<string, [op: number, swap: boolean]> = {
  jeq: [0x15, false], jne: [0x15, true], jneq: [0x15, true], jgt: [0x25, false], jle: [0x25, true], jge: [0x35, false], jlt: [0x35, true], jset: [0x45, false],
};
const ALU: Record<string, number> = { and: 0x54, or: 0x44, rsh: 0x74, lsh: 0x64, add: 0x04, sub: 0x14 };

class Bad extends Error {}

function value(s: string): number {
  const t = s.replace(/^#/, "").trim();
  if (/^(0x[\da-f]+|\d+)$/i.test(t)) {
    const n = Number(t);
    if (n > 0xffffffff) throw new Bad(`${t} doesn't fit in 32 bits, which is all one comparison holds`);
    return n;
  }
  const n = NAMES[t.toLowerCase()];
  if (n === undefined) throw new Bad(`unknown name “${t}”: a number works too`);
  return n;
}

function offset(s: string): number {
  const t = s.toLowerCase().replace(/\s/g, "");
  if (t === "nr") return 0;
  if (t === "arch") return 4;
  let m = /^\[(0x[\da-f]+|\d+)\]$/.exec(t);
  if (m) {
    const at = Number(m[1]);
    if (at % 4 || at >= 64) throw new Bad(at >= 64 ? "the record ends after byte 63" : "loads start at a multiple of 4");
    return at;
  }
  m = /^args\[([0-5])\](\+4)?$/.exec(t);
  if (m) return 16 + 8 * Number(m[1]) + (m[2] ? 4 : 0);
  throw new Bad(`can't load “${s}”: only nr, arch, args[0] to args[5], each + 4 for the upper half, or a byte offset like [8]`);
}

function answer(s: string): number {
  const t = s.replace(/^#/, "").trim();
  const errno = /^errno\s*\(\s*(\w+)\s*\)$/i.exec(t);
  if (errno) {
    const n = ERRNO[errno[1].toUpperCase()] ?? (/^\d+$/.test(errno[1]) ? Number(errno[1]) : NaN);
    if (!(n >= 0 && n < 4096)) throw new Bad(`unknown error “${errno[1]}”`);
    return 0x50000 + n;
  }
  const a = ACTIONS[t.toLowerCase()];
  if (a !== undefined) return a;
  if (/^(0x[\da-f]+|\d+)$/i.test(t) && Number(t) <= 0xffffffff) return Number(t);
  throw new Bad(`ret takes ALLOW, ERRNO(EPERM), KILL or LOG, not “${t}”`);
}

export function assemble(text: string): Program {
  const rows: { line: number; op: string; arg: string }[] = [];
  const labels = new Map<string, number>();
  const fail = (line: number, e: unknown): Program => ({ insns: [], lines: [], error: { line, text: (e as Error).message } });
  const source = text.split("\n");
  for (let i = 0; i < source.length; i++) {
    let s = source[i].replace(/;.*$|\/\*.*?\*\//g, "").trim();
    for (let m; (m = /^([A-Za-z_]\w*)\s*:\s*/.exec(s)); s = s.slice(m[0].length)) {
      if (labels.has(m[1])) return fail(i + 1, new Bad(`there are two labels “${m[1]}”`));
      labels.set(m[1], rows.length);
    }
    if (!s) continue;
    const [, op, arg] = /^(\S+)\s*(.*)$/.exec(s)!;
    rows.push({ line: i + 1, op: op.toLowerCase(), arg });
    if (rows.length > 4096) return fail(i + 1, new Bad("a filter may have at most 4,096 instructions"));
  }
  const insns: Insn[] = [];
  for (const [i, { line, op, arg }] of rows.entries()) {
    try {
      const to = (name: string): number => {
        const at = labels.get(name);
        if (at === undefined) throw new Bad(`no label “${name}”`);
        if (at >= rows.length) throw new Bad(`nothing follows the label “${name}”`);
        if (at <= i) throw new Bad("a jump can only go forward");
        return at - i - 1;
      };
      if (op === "ld") insns.push({ code: 0x20, jt: 0, jf: 0, k: offset(arg) });
      else if (op === "ret") insns.push({ code: 0x06, jt: 0, jf: 0, k: answer(arg) });
      else if (op === "ja" || op === "jmp") insns.push({ code: 0x05, jt: 0, jf: 0, k: to(arg) });
      else if (op in ALU) {
        const k = value(arg);
        if (op.endsWith("sh") && k > 31) throw new Bad("a 32-bit value can't be shifted by more than 31");
        insns.push({ code: ALU[op], jt: 0, jf: 0, k });
      }
      else if (op in JUMPS) {
        const [k, a, b, extra] = arg.split(",").map((x) => x.trim());
        if (!a || extra !== undefined) throw new Bad(`write ${op} value, label`);
        const [code, swap] = JUMPS[op];
        const yes = to(a);
        const no = b ? to(b) : 0;
        if (Math.max(yes, no) > 255) throw new Bad("a conditional jump reaches at most 255 instructions ahead");
        insns.push({ code, jt: swap ? no : yes, jf: swap ? yes : no, k: value(k) });
      } else throw new Bad(`unknown instruction “${op}”`);
    } catch (e) {
      if (!(e instanceof Bad)) throw e;
      return fail(line, e);
    }
  }
  if (!insns.length) return fail(1, new Bad("an empty filter can't be installed"));
  if (insns.at(-1)!.code !== 0x06) return fail(rows.at(-1)!.line, new Bad("the last instruction has to be a ret"));
  return { insns, lines: rows.map((r) => r.line) };
}

/** Sixteen hex digits an instruction, as calls.c reads them. */
export const hex = (p: Insn[]): string => p.map((i) => i.code.toString(16).padStart(4, "0") + i.jt.toString(16).padStart(2, "0") + i.jf.toString(16).padStart(2, "0") + i.k.toString(16).padStart(8, "0")).join("");

export const unhex = (s: string): Uint8Array => Uint8Array.from(s.match(/../g) ?? [], (b) => parseInt(b, 16));

const jumps = (op: number, a: number, k: number): boolean => (op === 0x10 ? a === k : op === 0x20 ? a > k : op === 0x30 ? a >= k : (a & k) !== 0);

function alu(op: number, a: number, k: number): number {
  if (op === 0x50) return (a & k) >>> 0;
  if (op === 0x40) return (a | k) >>> 0;
  if (op === 0x70) return a >>> k;
  if (op === 0x60) return (a << k) >>> 0;
  return (op === 0 ? a + k : a - k) >>> 0;
}

/** Runs a filter over one call's 64 bytes. Every jump goes forward, so it always ends. */
export function run(p: Insn[], record: Uint8Array): { answer: number; path: number[] } {
  const view = new DataView(record.buffer, record.byteOffset, record.byteLength);
  const path: number[] = [];
  let a = 0;
  for (let pc = 0; ; pc++) {
    const { code, jt, jf, k } = p[pc];
    path.push(pc);
    if (code === 0x06) return { answer: k, path };
    if (code === 0x20) a = view.getUint32(k, true);
    else if (code === 0x05) pc += k;
    else if ((code & 7) === 5) pc += jumps(code & 0xf0, a, k) ? jt : jf;
    else a = alu(code & 0xf0, a, k);
  }
}

/** The kernel's seccomp_is_const_allow: does the filter allow this number, seen through this entry, whatever else is in the record? */
export function alwaysAllowed(p: Insn[], record: Uint8Array): boolean {
  const view = new DataView(record.buffer, record.byteOffset, record.byteLength);
  const nr = view.getUint32(0, true);
  const arch = view.getUint32(4, true);
  if (nr >= NUMBERS) return false;
  let a = 0;
  for (let pc = 0; pc < p.length; pc++) {
    const { code, jt, jf, k } = p[pc];
    if (code === 0x06) return k === ALLOW;
    if (code === 0x20) {
      if (k > 4) return false;
      a = k ? arch : nr;
    } else if (code === 0x05) pc += k;
    else if ((code & 7) === 5) pc += jumps(code & 0xf0, a, k) ? jt : jf;
    else if (code === 0x54) a = (a & k) >>> 0;
    else return false;
  }
  return false;
}

export function verdict(answer: number): string {
  const action = (answer & 0xffff0000) >>> 0;
  if (answer >>> 16 === 0x8000) return "killed";
  if (action === ALLOW) return "allowed";
  if (action === 0x7ffc0000) return "allowed, logged";
  if (action === 0x50000) return `refused, ${Object.keys(ERRNO).find((e) => ERRNO[e] === (answer & 0xffff)) ?? `error ${answer & 0xffff}`}`;
  if (action === 0x30000) return "signal";
  if (action === 0x7fc00000) return "asks a supervisor";
  if (action === 0x7ff00000) return "asks a tracer";
  return "killed";
}
