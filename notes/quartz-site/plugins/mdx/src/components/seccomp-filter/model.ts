// A classic BPF interpreter for seccomp filters, and the Linux 6.18 action
// cache's emulation of one. No DOM access: the tests and render.ts run this in
// Node.
//
// The interpreter runs a program over struct seccomp_data
//   { int nr; u32 arch; u64 instruction_pointer; u64 args[6]; }
// (64 bytes, little-endian) and returns the filter's 32-bit result, every
// program counter it executed, and which argument words it loaded.
//
// The cache follows kernel/seccomp.c: when a filter is attached,
// seccomp_cache_prepare() calls seccomp_is_const_allow() for every syscall
// number of each architecture. That function walks the program knowing only nr
// and arch: a load of any other field, or any instruction it does not model,
// means "not constant"; reaching RET with a constant means cacheable only if
// the value is SECCOMP_RET_ALLOW. A number whose bit is set in the bitmap is
// allowed at syscall entry without running any filter
// (seccomp_cache_check_allow). seccomp_uprobe_exception() makes uretprobe and
// uprobe cacheable on the native architecture whatever the filter says.

import { NAMES, PROGRAMS } from "./data";

export interface Insn {
  code: number;
  jt: number;
  jf: number;
  k: number;
}

export type Layout = "linear" | "tree";
export const LAYOUTS: Layout[] = ["linear", "tree"];

export const AUDIT_ARCH_X86_64 = 0xc000003e;
export const AUDIT_ARCH_I386 = 0x40000003;
/** Entries in the x86_64 syscall table on Linux 6.18 (numbers 0 to 469); the cache bitmap has this many bits. */
export const NR_SYSCALLS = 470;
const NR_URETPROBE = 335;
const NR_UPROBE = 336;

export const RET = {
  KILL_PROCESS: 0x80000000,
  KILL_THREAD: 0x00000000,
  TRAP: 0x00030000,
  ERRNO: 0x00050000,
  USER_NOTIF: 0x7fc00000,
  TRACE: 0x7ff00000,
  LOG: 0x7ffc0000,
  ALLOW: 0x7fff0000,
};

/** The x86_64 name of a syscall number, or "" if the number is unassigned. */
const NAME_LIST = NAMES.split(",");
export const syscallName = (nr: number): string => (nr >= 0 && nr < NAME_LIST.length ? NAME_LIST[nr] : "");
export const syscallNumber = (name: string): number => NAME_LIST.indexOf(name);

function fromBase64(b64: string): Uint8Array {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = b64.replace(/=+$/, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0, acc = 0, o = 0;
  for (const ch of clean) {
    acc = (acc << 6) | abc.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xff;
    }
  }
  return out;
}

/** Decodes an array of struct sock_filter {u16 code; u8 jt; u8 jf; u32 k}, little-endian. */
export function decode(bytes: Uint8Array): Insn[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Insn[] = [];
  for (let i = 0; i + 8 <= bytes.length; i += 8) {
    out.push({ code: v.getUint16(i, true), jt: v.getUint8(i + 2), jf: v.getUint8(i + 3), k: v.getUint32(i + 4, true) });
  }
  return out;
}

const cache: Partial<Record<Layout, Insn[]>> = {};
export function program(layout: Layout): Insn[] {
  return (cache[layout] ??= decode(fromBase64(PROGRAMS[layout])));
}

export interface SeccompData {
  nr: number;
  arch: number;
  ip?: bigint;
  args: bigint[];
}

/** The 32-bit word at byte offset k of struct seccomp_data. */
function word(d: SeccompData, k: number): number {
  const u64 = (x: bigint, hi: boolean) => Number((hi ? x >> 32n : x) & 0xffffffffn);
  if (k === 0) return d.nr >>> 0;
  if (k === 4) return d.arch >>> 0;
  if (k === 8 || k === 12) return u64(d.ip ?? 0n, k === 12);
  const i = (k - 16) >> 3;
  return u64(d.args[i] ?? 0n, (k - 16) % 8 === 4);
}

/** Field name for a load at offset k. */
export function field(k: number): string {
  if (k === 0) return "nr";
  if (k === 4) return "arch";
  if (k === 8) return "ip (low)";
  if (k === 12) return "ip (high)";
  return `args[${(k - 16) >> 3}] (${(k - 16) % 8 === 4 ? "high" : "low"})`;
}

export interface Run {
  /** The filter's return value. */
  ret: number;
  /** Program counters in the order executed; the last is the RET. */
  pcs: number[];
  /** Byte offsets of every seccomp_data load executed, in order. */
  loads: number[];
}

/**
 * Runs a classic BPF program as the kernel's seccomp would (the subset
 * seccomp_check_filter accepts). Throws on an invalid program.
 */
export function run(prog: Insn[], d: SeccompData): Run {
  let A = 0, X = 0, pc = 0;
  const M = new Uint32Array(16);
  const pcs: number[] = [], loads: number[] = [];
  for (let steps = 0; steps <= prog.length; steps++) {
    const ins = prog[pc];
    if (!ins) throw new Error(`pc ${pc} outside the program`);
    pcs.push(pc);
    const { code, k } = ins;
    const cls = code & 7;
    const srcX = (code & 8) !== 0;
    switch (cls) {
      case 0: // LD
        if (code === 0x20) {
          if (k % 4 || k >= 64) throw new Error(`bad load offset ${k}`);
          A = word(d, k);
          loads.push(k);
        } else if (code === 0x80) A = 64; // ld len
        else if (code === 0x00) A = k >>> 0;
        else if (code === 0x60) A = M[k];
        else throw new Error(`unsupported ld ${code.toString(16)}`);
        break;
      case 1: // LDX
        if (code === 0x01) X = k >>> 0;
        else if (code === 0x61) X = M[k];
        else if (code === 0x81) X = 64;
        else throw new Error(`unsupported ldx ${code.toString(16)}`);
        break;
      case 2:
        M[k] = A;
        break;
      case 3:
        M[k] = X;
        break;
      case 4: { // ALU
        const s = srcX ? X : k >>> 0;
        switch (code & 0xf0) {
          case 0x00: A = (A + s) >>> 0; break;
          case 0x10: A = (A - s) >>> 0; break;
          case 0x20: A = Math.imul(A, s) >>> 0; break;
          case 0x30: if (s === 0) return { ret: 0, pcs, loads }; A = Math.floor(A / s) >>> 0; break;
          case 0x40: A = (A | s) >>> 0; break;
          case 0x50: A = (A & s) >>> 0; break;
          case 0x60: A = s >= 32 ? 0 : (A << s) >>> 0; break;
          case 0x70: A = s >= 32 ? 0 : A >>> s; break;
          case 0x80: A = (0 - A) >>> 0; break;
          case 0x90: if (s === 0) return { ret: 0, pcs, loads }; A = (A % s) >>> 0; break;
          case 0xa0: A = (A ^ s) >>> 0; break;
          default: throw new Error(`unsupported alu ${code.toString(16)}`);
        }
        break;
      }
      case 5: { // JMP
        const op = code & 0xf0;
        if (op === 0x00) {
          pc += k + 1;
          continue;
        }
        const s = srcX ? X : k >>> 0;
        const c = op === 0x10 ? A === s : op === 0x20 ? A > s : op === 0x30 ? A >= s : op === 0x40 ? (A & s) !== 0 : null;
        if (c === null) throw new Error(`unsupported jmp ${code.toString(16)}`);
        pc += 1 + (c ? ins.jt : ins.jf);
        continue;
      }
      case 6: // RET
        return { ret: ((code & 0x18) === 0x10 ? A : k) >>> 0, pcs, loads };
      case 7: // MISC
        if (code === 0x07) X = A;
        else if (code === 0x87) A = X;
        else throw new Error(`unsupported misc ${code.toString(16)}`);
        break;
    }
    pc += 1;
  }
  throw new Error("program did not return");
}

export type ConstReason = "ret" | "load" | "insn" | "uprobe" | "range";
export interface ConstResult {
  /** True when the kernel caches this number as always allowed. */
  allow: boolean;
  reason: ConstReason;
  /** The instruction that decided it (the RET, the non-constant load, or the unknown instruction). */
  pc: number;
  /** For reason "ret": the constant result. */
  ret?: number;
}

/**
 * seccomp_is_const_allow() from kernel/seccomp.c: walks the program with only
 * nr and arch known. Note it uses pc += jt/jf inside a for loop that adds 1,
 * which is the same control flow as the interpreter.
 */
export function constAllow(prog: Insn[], nr: number, arch: number, exceptions = true): ConstResult {
  if (exceptions && arch === AUDIT_ARCH_X86_64 && (nr === NR_URETPROBE || nr === NR_UPROBE)) return { allow: true, reason: "uprobe", pc: -1 };
  let reg = 0;
  for (let pc = 0; pc < prog.length; pc++) {
    const { code, k, jt, jf } = prog[pc];
    switch (code) {
      case 0x20: // BPF_LD | BPF_W | BPF_ABS
        if (k === 0) reg = nr >>> 0;
        else if (k === 4) reg = arch >>> 0;
        else return { allow: false, reason: "load", pc };
        break;
      case 0x06: // BPF_RET | BPF_K
        return { allow: k === RET.ALLOW, reason: "ret", pc, ret: k };
      case 0x05: // BPF_JMP | BPF_JA
        pc += k;
        break;
      case 0x15: // JEQ K
        pc += reg === k >>> 0 ? jt : jf;
        break;
      case 0x35: // JGE K
        pc += reg >= k >>> 0 ? jt : jf;
        break;
      case 0x25: // JGT K
        pc += reg > k >>> 0 ? jt : jf;
        break;
      case 0x45: // JSET K
        pc += (reg & k) !== 0 ? jt : jf;
        break;
      case 0x54: // BPF_ALU | BPF_AND | BPF_K
        reg = (reg & k) >>> 0;
        break;
      default:
        return { allow: false, reason: "insn", pc };
    }
  }
  return { allow: false, reason: "insn", pc: prog.length };
}

/**
 * What seccomp_cache_check_allow() decides at syscall entry: numbers outside
 * the bitmap (0 to NR_SYSCALLS - 1) always run the filters.
 */
export function cacheLookup(prog: Insn[], nr: number, arch: number): ConstResult {
  if (nr < 0 || nr >= NR_SYSCALLS) return { allow: false, reason: "range", pc: -1 };
  return constAllow(prog, nr, arch);
}

/** Every syscall number the kernel would cache as allowed for one filter and architecture. */
export function cacheable(prog: Insn[], arch: number): number[] {
  const out: number[] = [];
  for (let nr = 0; nr < NR_SYSCALLS; nr++) if (constAllow(prog, nr, arch).allow) out.push(nr);
  return out;
}

const ERRNO_NAMES: Record<number, string> = { 1: "EPERM", 13: "EACCES", 22: "EINVAL", 38: "ENOSYS" };

/** SECCOMP_RET_* as text, e.g. ALLOW, ERRNO(EPERM), KILL_THREAD. */
export function actionName(ret: number): string {
  const action = (ret & 0xffff0000) >>> 0;
  const data = ret & 0xffff;
  switch (action) {
    case RET.ALLOW: return "ALLOW";
    case RET.ERRNO: return `ERRNO(${ERRNO_NAMES[data] ?? data})`;
    case RET.KILL_PROCESS: return "KILL_PROCESS";
    case RET.KILL_THREAD: return "KILL_THREAD";
    case RET.TRAP: return "TRAP";
    case RET.USER_NOTIF: return "USER_NOTIF";
    case RET.TRACE: return "TRACE";
    case RET.LOG: return "LOG";
    default: return `0x${ret.toString(16)}`;
  }
}

export type Tone = "allow" | "errno" | "kill";
export function actionTone(ret: number): Tone {
  const action = (ret & 0xffff0000) >>> 0;
  if (action === RET.ALLOW || action === RET.LOG) return "allow";
  if (action === RET.KILL_PROCESS || action === RET.KILL_THREAD) return "kill";
  return "errno";
}

const hex = (k: number) => `0x${(k >>> 0).toString(16)}`;
const OPS: Record<number, string> = { 0x10: "==", 0x20: ">", 0x30: ">=", 0x40: "&" };

/**
 * One instruction as text. `loaded` names what the most recent executed load
 * fetched, so a comparison against nr can name the syscall.
 */
export function disasm(ins: Insn, pc: number, loaded: string | null = null): string {
  const { code, k, jt, jf } = ins;
  const cls = code & 7;
  if (code === 0x20) return `A = ${field(k)}`;
  if (code === 0x00) return `A = ${hex(k)}`;
  if (cls === 6) return (code & 0x18) === 0x10 ? "return A" : `return ${actionName(k)}`;
  if (code === 0x54) return `A &= ${hex(k)}`;
  if (code === 0x05) return `goto ${pc + 1 + k}`;
  if (cls === 5) {
    const op = OPS[code & 0xf0] ?? "?";
    const nrish = loaded === "nr" && !(code & 8) && k >>> 0 < 0x10000;
    let rhs = (code & 8) !== 0 ? "X" : nrish ? String(k) : hex(k);
    if (nrish && op === "==" && syscallName(k)) rhs += ` (${syscallName(k)})`;
    const cond = op === "&" ? `A & ${rhs}` : `A ${op} ${rhs}`;
    return `if ${cond} goto ${pc + 1 + jt} else ${pc + 1 + jf}`;
  }
  return `op ${hex(code)} k=${hex(k)}`;
}

/** For each executed pc, what the most recent executed load fetched before it ran. */
export function loadedBefore(prog: Insn[], pcs: number[]): (string | null)[] {
  const out: (string | null)[] = [];
  let last: string | null = null;
  for (const pc of pcs) {
    out.push(last);
    const ins = prog[pc];
    if (ins.code === 0x20) last = ins.k === 0 ? "nr" : ins.k === 4 ? "arch" : "arg";
    else if (ins.code === 0x00 || ins.code === 0x54) last = last === "nr" ? "value" : last;
  }
  return out;
}

export type Cell = "cached" | "args" | "errno" | "kill" | "uprobe" | "none";

/** What happens to each syscall number 0..469 under one program and arch, with all arguments 0. */
export function overview(prog: Insn[], arch: number): Cell[] {
  const out: Cell[] = [];
  const zeros = [0n, 0n, 0n, 0n, 0n, 0n];
  for (let nr = 0; nr < NR_SYSCALLS; nr++) {
    const c = constAllow(prog, nr, arch);
    if (c.allow) {
      out.push(c.reason === "uprobe" ? "uprobe" : "cached");
      continue;
    }
    const r = run(prog, { nr, arch, args: zeros });
    if (r.loads.some((k) => k >= 16)) out.push("args");
    else if (actionTone(r.ret) === "kill") out.push("kill");
    else out.push(arch === AUDIT_ARCH_X86_64 && !syscallName(nr) ? "none" : "errno");
  }
  return out;
}

/** Parses a 64-bit argument typed as decimal or 0x hex; null if it is not one. */
export function parseArg(text: string): bigint | null {
  const t = text.trim().replace(/_/g, "");
  if (!/^(0x[0-9a-f]+|[0-9]+)$/i.test(t)) return null;
  const v = BigInt(t);
  return v >= 0n && v < 1n << 64n ? v : null;
}
