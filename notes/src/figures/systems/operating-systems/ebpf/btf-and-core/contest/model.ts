// The contest: a program compiled against one struct task is loaded on a kernel
// that has another. Matching, compatibility and the patched numbers follow
// libbpf's relo_core.c; the test compares them, and what each program reads,
// with libbpf 1.7 and a running kernel.

import { CError, type Type, structs } from "./c.ts";

export type Program = "plain" | "careful";
export const PROGRAMS: Program[] = ["plain", "careful"];

/** The process has used 10 seconds of CPU, on a kernel whose timer ticks 250 times a second. */
export const SECONDS = 10;
export const HZ = 250;
export const TICKS = SECONDS * HZ;
/** What the program was compiled with: utime at byte 16, 8 bytes, no shifts. */
export const COMPILED = { offset: 16, size: 8, left: 0, right: 0 };

/** One value in the object: where it is and what the kernel put there. */
export interface Leaf {
  /** As C reaches it, e.g. "comm" or "times.utime". */
  path: string;
  bit: number;
  bits: number;
  type: Type;
  value: bigint;
  /** Written as text, for arrays of char. */
  chars?: string;
  isUtime: boolean;
}

export interface Hole {
  offset: number;
  size: number;
  left: number;
  right: number;
  signed: boolean;
}

export type Cause =
  | "right"
  /** The bytes after a narrower field happened to be zero. */
  | "lucky"
  /** A narrower field, and its neighbours read with it. */
  | "width"
  /** A bit-field, read as if it were the whole word. */
  | "bits"
  /** The number is what the kernel keeps, and means something else. */
  | "unit"
  /** The kernel's own field is too small for its own count. */
  | "overflow"
  | "no-struct"
  | "no-field"
  | "no-match";

export interface Result {
  cause: Cause;
  loads: boolean;
  leaves: Leaf[];
  size: number;
  /** The numbers libbpf writes into the program, or null when it can't. */
  hole: Hole | null;
  /** The bytes the program reads, from and to. */
  window: [number, number] | null;
  /** What it makes of them. */
  value: bigint | null;
  /** The type of the kernel's utime, when there is one. */
  type: Type | null;
  utime: Leaf | null;
  bytes: Uint8Array;
}

const mask = (bits: number): bigint => (1n << BigInt(bits)) - 1n;

/** A made-up value for a member the reader named, the same every time. */
function madeUp(path: string, type: Type): bigint {
  let h = 2166136261;
  for (const c of path) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  if (type.kind === "ptr") return 0xffff888100000000n + BigInt((h >>> 4) * 16);
  if (type.kind === "float") return type.size === 4 ? 0x3fc00000n : 0x3ff8000000000000n;
  if (type.kind === "enum" || type.bool) return 1n;
  return BigInt(path === "pid" ? 1207 : path === "state" ? 1 : 1 + (h % 100));
}

const isChar = (t: Type): boolean => t.kind === "int" && t.size === 1 && !t.bool;
const MAX_LEAVES = 4000;

/** Every value in the object, in the order the struct declares them. */
export function leavesOf(task: Type, perTick: bigint): Leaf[] {
  const out: Leaf[] = [];
  const walk = (t: Type, path: string, bit: number, width: number) => {
    if (out.length > MAX_LEAVES) throw new CError(`that is more than the ${MAX_LEAVES} values this page lays out`);
    if (t.members) {
      for (const m of t.members) walk(m.type, m.name ? (path ? `${path}.${m.name}` : m.name) : path, bit + m.bit, m.width);
    } else if (t.kind === "array") {
      if (isChar(t.of!)) {
        const last = path.split(".").pop()!.replace(/\[\d+\]/g, "");
        const chars = (path === "comm" ? "firefox" : last).slice(0, t.length! - 1);
        if (t.length) out.push({ path, bit, bits: t.size * 8, type: t, value: 0n, chars, isUtime: false });
      } else for (let i = 0; i < t.length!; i++) walk(t.of!, `${path}[${i}]`, bit + i * t.of!.size * 8, 0);
    } else if (t.size > 0) {
      const bits = width || t.size * 8;
      const isUtime = path === "utime";
      const counts = /(^|\.)(utime|user_time)$/.test(path) && t.kind === "int";
      const value = (isUtime || counts ? perTick * BigInt(TICKS) : madeUp(path, t)) & mask(bits);
      out.push({ path, bit, bits, type: t, value: isUtime && t.bool && value ? 1n : value, isUtime });
    }
  };
  walk(task, "", 0, 0);
  return out;
}

/** The object as bytes, utime written last in case a union shares its place. */
export function image(leaves: Leaf[], size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  for (const l of [...leaves].sort((a, b) => Number(a.isUtime) - Number(b.isUtime))) {
    if (l.chars !== undefined) {
      bytes.fill(0, l.bit / 8, (l.bit + l.bits) / 8);
      for (let i = 0; i < l.chars.length; i++) bytes[l.bit / 8 + i] = l.chars.charCodeAt(i);
      continue;
    }
    for (let b = 0; b < l.bits; b++) {
      const at = l.bit + b;
      const on = (l.value >> BigInt(b)) & 1n;
      bytes[at >> 3] = on ? bytes[at >> 3] | (1 << (at & 7)) : bytes[at >> 3] & ~(1 << (at & 7));
    }
  }
  return bytes;
}

/** A name without the suffix after its last ___, which libbpf ignores. */
export const essential = (name: string): string => name.replace(/^(.*[^_])___[^_].*$/, "$1");

interface Found {
  type: Type;
  bit: number;
  width: number;
}

/** bpf_core_match_member(): by name, through members that have none. */
function match(t: Type, name: string, base = 0): Found | null {
  for (const m of t.members!) {
    if (m.name === name) return { type: m.type, bit: base + m.bit, width: m.width };
    if (!m.name && m.type.members) {
      const inner = match(m.type, name, base + m.bit);
      if (inner) return inner;
    }
  }
  return null;
}

/** bpf_core_calc_field_relo(), for the six numbers the careful program asks for. */
export function holeFor(f: Found): Hole {
  let size = f.type.size;
  let offset = Math.floor(f.bit / 8);
  let bits = size * 8;
  if (f.width) {
    bits = f.width;
    offset = Math.floor(offset / size) * size;
    while (f.bit + bits - offset * 8 > size * 8) {
      size *= 2;
      offset = Math.floor(f.bit / 8 / size) * size;
    }
  }
  return { offset, size, left: 64 - (f.bit + bits - offset * 8), right: 64 - bits, signed: !!f.type.signed };
}

export function play(source: string, perTick: bigint, program: Program): Result {
  const all = structs(source);
  const candidates = all.filter((s) => essential(s.name) === "task");
  if (candidates.length > 1) throw new CError("two of these structs count as task, because a suffix after ___ is ignored");
  const task = candidates[0] ?? all.at(-1);
  const leaves = task ? leavesOf(task, perTick) : [];
  const size = task?.size ?? 0;
  const bytes = image(leaves, size);
  const found = candidates.length ? match(task!, "utime") : null;
  const base = { leaves, size, bytes, hole: null, window: null, value: null, loads: false, utime: null, type: found?.type ?? null };
  if (!candidates.length) return { ...base, cause: "no-struct" };
  if (!found) return { ...base, cause: "no-field" };
  if (found.type.kind !== "int") return { ...base, cause: "no-match" };

  const hole = holeFor(found);
  const read = program === "plain" ? COMPILED.size : hole.size;
  const window: [number, number] = [hole.offset, hole.offset + read];
  let value = 0n;
  for (let i = read - 1; i >= 0; i--) value = (value << 8n) | BigInt(beyond(bytes, hole.offset + i));
  if (program === "careful") {
    value = (value << BigInt(hole.left)) & mask(64);
    value = (hole.signed ? BigInt.asIntN(64, value) : value) >> BigInt(hole.right);
    value = BigInt.asUintN(64, value);
  }
  const utime = leaves.find((l) => l.isUtime)!;
  const kept = hole.signed ? BigInt.asUintN(64, BigInt.asIntN(utime.bits, utime.value)) : utime.value;
  const cause: Cause =
    value !== kept ? (found.width ? "bits" : "width")
    : kept !== BigInt.asUintN(64, perTick * BigInt(TICKS)) ? "overflow"
    : perTick !== 1n ? "unit"
    : program === "plain" && (hole.size < 8 || found.width) ? "lucky"
    : "right";
  return { ...base, cause, loads: true, hole, window, value, utime };
}

/** Bytes past the end of the object belong to whatever comes next in memory. */
export const beyond = (bytes: Uint8Array, at: number): number => (at < bytes.length ? bytes[at] : 0x5a);

/** 2500 as "10", the way the program turns ticks into seconds. */
export function seconds(value: bigint): string {
  const s = BigInt.asIntN(64, value);
  if (s % BigInt(HZ) && s < 100_000n && s > -100_000n) return (Number(s) / HZ).toFixed(1).replace(/\.0$/, "");
  return (s / BigInt(HZ)).toLocaleString("en-US");
}

export interface State {
  source: string;
  perTick: string;
  program: Program;
}

const task = (body: string): string => `struct task {\n${body.trim().split("\n").map((l) => `    ${l.trim()}`).join("\n")}\n};`;

/** The kernel the figure opens with: one member newer than the program. */
export const START = task(`int pid;
  unsigned long start;
  long state;
  unsigned long utime;
  char comm[16];`);

/** Named states the text can put the figure in. */
export const STATES: Record<string, State> = {
  start: { source: START, perTick: "1", program: "plain" },
  rename: { source: START.replace("utime", "user_time"), perTick: "1", program: "plain" },
  inner: { source: START.replace("unsigned long utime;", "struct {\n        unsigned long utime;\n    } times;"), perTick: "1", program: "plain" },
  anonymous: { source: START.replace("unsigned long utime;", "struct {\n        unsigned long utime;\n    };"), perTick: "1", program: "plain" },
  narrow: { source: START.replace("unsigned long utime", "unsigned int utime"), perTick: "1", program: "plain" },
  lucky: { source: task("int pid;\nunsigned long start;\nunsigned int utime;\nlong state;\nchar comm[16];"), perTick: "1", program: "plain" },
  bits: { source: START.replace("unsigned long utime;", "unsigned long flags : 4;\n    unsigned long utime : 60;"), perTick: "1", program: "plain" },
  unit: { source: START, perTick: "4000000", program: "plain" },
  "careful narrow": { source: START.replace("unsigned long utime", "unsigned int utime"), perTick: "1", program: "careful" },
  "careful bits": { source: START.replace("unsigned long utime;", "unsigned long flags : 4;\n    unsigned long utime : 60;"), perTick: "1", program: "careful" },
  "careful unit": { source: START, perTick: "4000000", program: "careful" },
};
