// Replays a BPF verifier log (log_level 2, Linux 6.18) one processed
// instruction at a time and reconstructs the register state the verifier
// held at each step. No DOM access: the tests and render.ts run this in Node.
//
// What the log contains, following kernel/bpf/verifier.c and kernel/bpf/log.c:
//
//   "  5: 0123...... (2d) if r1 > r3 goto pc+6"   the "Live regs before insn"
//        listing: every instruction, with the registers live before it.
//   "0: R1=ctx() R10=fp0"                          the initial state.
//   "; void *data = ... @ vdemo.bpf.c:11"          the C line of what follows.
//   "5: (2d) if r1 > r3 goto pc+6 ; R1=... R3=..." one processed instruction,
//        then the registers and stack slots it read or wrote ("scratched"),
//        in their state after it. Registers it did not touch are not printed.
//   "6: R1=... R2=..."                             the same scratched set on a
//        line of its own, when other output came between (print_insn_state).
//   "from 10 to 12: R0=2 R1=17 ..."                the verifier finished a path
//        and resumes a branch it queued at insn 10, with that branch's whole
//        state; "from 7 to 11: safe" means the branch was pruned.
//   "mark_precise: ... before 2: (67) r1 <<= 3"    precision backtracking.
//   "processed 16 insns (limit 1000000) ..."       the closing statistics.
//
// Two state changes are not printed and are applied here: a helper call makes
// R1 to R5 uninitialized (caller-saved), and a comparison of a packet pointer
// with pkt_end extends the checked range to every packet pointer with the same
// id (find_good_pkt_pointers keeps the maximum range).

export type Regs = Record<string, string>;

export interface Insn {
  pc: number;
  /** Opcode byte in hex, as the log prints it. */
  op: string;
  text: string;
  /** The "Live regs before insn" column: a digit for each live register. */
  live: string;
}

export interface Step {
  pc: number;
  op: string;
  text: string;
  /** The C line the log printed before this instruction. */
  src: { line: number; text: string } | null;
  /** Registers and stack slots printed for this instruction. */
  delta: Regs;
  before: Regs;
  after: Regs;
  /** The path switch that led here, if any. */
  branch: { from: number; to: number } | null;
  /** A queued branch that was pruned instead of explored. */
  pruned: boolean;
  /** Registers whose packet range the comparison extended without printing them. */
  propagated: string[];
  /** Registers made uninitialized by a helper call. */
  clobbered: string[];
  /** Precision backtracking: the registers marked and the instructions walked back through. */
  precise: { regs: string; through: number[] } | null;
  /** Error lines printed after this instruction. */
  error: string[];
}

export interface Replay {
  name: string;
  insns: Insn[];
  steps: Step[];
  accepted: boolean;
  processed: number;
  totalStates: number;
  peakStates: number;
  /** Every printed state line, with what the model held there, for the tests. */
  checks: Check[];
}

export interface Check {
  kind: "from" | "after-from" | "delta";
  pc: number;
  printed: Regs;
  model: Regs;
  /** Registers the instruction before the line may change without the model knowing. */
  exempt: string[];
  /** For a from-line: the state when the jump at `from` was processed. */
  atBranch?: Regs;
  branchOperands?: string[];
}

const RE_LIVE = /^\s+(\d+): ([.\d]{10}) \(([0-9a-f]{2})\) (.*)$/;
const RE_INSN = /^(\d+): \(([0-9a-f]{2})\) (.*?)(?:\s+; (.*))?$/;
const RE_STATE = /^(\d+): ((?:R\d+|fp-?\d+).*)$/;
const RE_FROM = /^from (\d+) to (\d+): (.*)$/;
const RE_SRC = /^; (.*?) @ \S+:(\d+)$/;
const RE_PRECISE = /^mark_precise: frame\d+: regs=(\S*) stack=(\S*) before (\d+):/;
const RE_STATS = /^processed (\d+) insns .* total_states (\d+) peak_states (\d+)/;

/** Splits "R1=pkt(off=14,r=14) R3=pkt_end() fp-8=mmmm????" into a map. */
export function parseState(s: string): Regs {
  const out: Regs = {};
  for (const tok of s.trim().split(/\s+(?=(?:R\d+|fp-?\d+)(?:_\w+)?=)/)) {
    const m = /^(R\d+|fp-?\d+)(?:_\w+)?=(.*)$/.exec(tok);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

/** Splits a register value into its type and attributes: "pkt(off=14,r=14)" -> pkt, {off:14, r:14}. */
export function parseValue(v: string): { type: string; attrs: Record<string, string>; order: string[] } {
  const m = /^([a-z_]+)\((.*)\)$/.exec(v);
  if (!m) return { type: v, attrs: {}, order: [] };
  const attrs: Record<string, string> = {};
  const order: string[] = [];
  let depth = 0, cur = "";
  const parts: string[] = [];
  for (const ch of m[2]) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur) parts.push(cur);
  for (const p of parts) {
    // "smax=umax=smax32=umax32=255" gives one value to several bounds.
    const names = p.split("=");
    const val = names.pop() ?? "";
    for (const n of names) {
      attrs[n] = val;
      order.push(n);
    }
  }
  return { type: m[1], attrs, order };
}

const isJump = (op: string): boolean => {
  const code = parseInt(op, 16);
  const cls = code & 7;
  return (cls === 5 || cls === 6) && (code & 0xf0) !== 0x80 && (code & 0xf0) !== 0x90 && (code & 0xf0) !== 0x00;
};
const isCall = (op: string): boolean => op === "85";

/** The register an instruction writes, from its text ("r2 += 14" -> R2), or null. */
export function destOf(text: string): string | null {
  const m = /^(?:r|w)(\d+) [^=]*=/.exec(text);
  return m ? `R${m[1]}` : null;
}

/** The registers a conditional jump compares ("if r1 > r3 goto" -> R1, R3). */
export function operandsOf(text: string): string[] {
  const m = /^if ([rw]\d+) \S+ ([rw]\d+|\S+) goto/.exec(text);
  if (!m) return [];
  return [m[1], m[2]].filter((x) => /^[rw]\d+$/.test(x)).map((x) => `R${x.slice(1)}`);
}

/** Applies find_good_pkt_pointers: same-id packet pointers keep the larger range. */
function propagate(state: Regs, before: Regs, delta: Regs): string[] {
  const touched: string[] = [];
  for (const [reg, v] of Object.entries(delta)) {
    const now = parseValue(v), prev = before[reg] ? parseValue(before[reg]) : null;
    if (now.type !== "pkt" || !prev || prev.type !== "pkt") continue;
    const r = Number(now.attrs.r ?? "0"), r0 = Number(prev.attrs.r ?? "0");
    if (!(r > r0)) continue;
    const id = now.attrs.id ?? "0";
    for (const [other, ov] of Object.entries(state)) {
      if (other === reg || other in delta) continue;
      const o = parseValue(ov);
      if (o.type !== "pkt" || (o.attrs.id ?? "0") !== id) continue;
      const orng = o.attrs.r === undefined ? 0 : Number(o.attrs.r);
      if (!(orng >= 0 && orng < r)) continue; // a negative range marks a pointer at or beyond pkt_end
      o.attrs.r = String(r);
      if (!o.order.includes("r")) o.order.push("r");
      state[other] = `pkt(${o.order.map((k) => `${k}=${o.attrs[k]}`).join(",")})`;
      touched.push(other);
    }
  }
  return touched;
}

export function replay(name: string, log: string): Replay {
  const lines = log.split("\n");
  const insns: Insn[] = [];
  const steps: Step[] = [];
  const checks: Check[] = [];
  let state: Regs = {};
  let src: Step["src"] = null;
  let pendingBranch: Step["branch"] = null;
  /** State before the most recent processing of each instruction. */
  const seenBefore = new Map<number, Regs>();
  let processed = 0, totalStates = 0, peakStates = 0;
  let started = false;
  let afterFrom = false;
  let accepted = true;

  for (const line of lines) {
    let m: RegExpExecArray | null;
    if ((m = RE_LIVE.exec(line))) {
      insns.push({ pc: Number(m[1]), live: m[2], op: m[3], text: m[4] });
      continue;
    }
    if ((m = RE_STATS.exec(line))) {
      [processed, totalStates, peakStates] = [Number(m[1]), Number(m[2]), Number(m[3])];
      continue;
    }
    if ((m = RE_SRC.exec(line))) {
      src = { text: m[1], line: Number(m[2]) };
      continue;
    }
    if ((m = RE_FROM.exec(line))) {
      const from = Number(m[1]), to = Number(m[2]);
      if (m[3] === "safe") {
        const insn = insns.find((i) => i.pc === to);
        steps.push({
          pc: to, op: insn?.op ?? "", text: insn?.text ?? "", src: null, delta: {}, before: {}, after: {},
          branch: { from, to }, pruned: true, propagated: [], clobbered: [], precise: null, error: [],
        });
        continue;
      }
      const printed = parseState(m[3]);
      const jump = insns.find((i) => i.pc === from);
      state = { ...printed };
      checks.push({ kind: "from", pc: to, printed, model: { ...state }, exempt: [], atBranch: seenBefore.get(from), branchOperands: jump ? operandsOf(jump.text) : [] });
      pendingBranch = { from, to };
      afterFrom = true;
      continue;
    }
    if ((m = RE_STATE.exec(line))) {
      const printed = parseState(m[2]);
      if (!started) {
        state = printed;
        started = true;
        continue;
      }
      if (afterFrom) {
        checks.push({ kind: "after-from", pc: Number(m[1]), printed, model: { ...state }, exempt: [] });
      } else {
        // The scratched set of the previous instruction, printed late.
        const last = steps[steps.length - 1];
        const exempt = last ? exemptOf(last) : [];
        checks.push({ kind: "delta", pc: Number(m[1]), printed, model: { ...(last ? last.before : state) }, exempt });
        if (last) {
          Object.assign(last.delta, printed);
          Object.assign(state, printed);
          last.propagated.push(...(isJump(last.op) ? propagate(state, last.before, printed) : []));
          last.after = { ...state };
        }
      }
      continue;
    }
    if ((m = RE_INSN.exec(line))) {
      const pc = Number(m[1]), op = m[2], text = m[3].trim();
      const before = { ...state };
      seenBefore.set(pc, before);
      const step: Step = {
        pc, op, text, src, delta: {}, before, after: before, branch: pendingBranch, pruned: false,
        propagated: [], clobbered: [], precise: null, error: [],
      };
      if (isCall(op)) {
        for (const r of ["R1", "R2", "R3", "R4", "R5"]) if (r in state) {
          delete state[r];
          step.clobbered.push(r);
        }
      }
      if (m[4]) {
        const delta = parseState(m[4]);
        checks.push({ kind: "delta", pc, printed: delta, model: before, exempt: exemptOf(step) });
        step.delta = delta;
        Object.assign(state, delta);
        if (isJump(op)) step.propagated = propagate(state, before, delta);
      }
      step.after = { ...state };
      steps.push(step);
      src = null;
      pendingBranch = null;
      afterFrom = false;
      continue;
    }
    if ((m = RE_PRECISE.exec(line))) {
      const last = steps[steps.length - 1];
      if (last) {
        last.precise ??= { regs: m[1], through: [] };
        last.precise.through.push(Number(m[3]));
      }
      continue;
    }
    if (!line.trim() || line.startsWith("func#") || line.startsWith("Live regs") || line.startsWith("(") || line.startsWith("mark_precise")) continue;
    // Anything else after an instruction is the reason the verifier stopped.
    const last = steps[steps.length - 1];
    if (last) last.error.push(line.trim());
    accepted = false;
  }
  return { name, insns, steps, accepted, processed, totalStates, peakStates, checks };
}

/** What a printed delta may legitimately change relative to the state before the instruction. */
function exemptOf(step: Step): string[] {
  if (isJump(step.op)) return operandsOf(step.text); // a comparison refines both operands
  const d = destOf(step.text);
  if (isCall(step.op)) return ["R0"];
  const out = d ? [d] : [];
  // A store to the stack changes the slot it writes.
  const st = /^\*\(u\d+ \*\)\(r10 (-\d+)\)/.exec(step.text);
  if (st) out.push(`fp${-8 * Math.ceil(-Number(st[1]) / 8)}`);
  return out;
}

// Plain-language readings of register values ------------------------------

const MASK64 = (1n << 64n) - 1n;

export interface Tnum {
  value: bigint;
  mask: bigint;
}

export function parseTnum(s: string): Tnum | null {
  const m = /^\(0x([0-9a-f]+); 0x([0-9a-f]+)\)$/.exec(s);
  return m ? { value: BigInt(`0x${m[1]}`), mask: BigInt(`0x${m[2]}`) } : null;
}

/** Bits of a tnum: which are unknown, which are known to be one; every other bit is known zero. */
export function tnumBits(t: Tnum): { unknown: number[]; ones: number[]; min: bigint; max: bigint } {
  const unknown: number[] = [], ones: number[] = [];
  for (let i = 0; i < 64; i++) {
    if ((t.mask >> BigInt(i)) & 1n) unknown.push(i);
    else if ((t.value >> BigInt(i)) & 1n) ones.push(i);
  }
  return { unknown, ones, min: t.value, max: (t.value | t.mask) & MASK64 };
}

const runs = (bits: number[]): string => {
  const out: string[] = [];
  for (let i = 0; i < bits.length; ) {
    let j = i;
    while (j + 1 < bits.length && bits[j + 1] === bits[j] + 1) j++;
    out.push(i === j ? `${bits[i]}` : `${bits[i]} to ${bits[j]}`);
    i = j + 1;
  }
  return out.join(", ");
};

const fmt = (s: string): string => {
  if (/^0x[0-9a-f]+$/.test(s)) {
    const n = BigInt(s);
    return n < 1000000n ? n.toString() : s;
  }
  return s;
};

export function describeTnum(t: Tnum): string {
  if (t.mask === 0n) return `every bit known: the value is ${t.value}`;
  const b = tnumBits(t);
  const parts = [`bits ${runs(b.unknown)} unknown`];
  if (b.ones.length) parts.push(`bits ${runs(b.ones)} known to be 1`);
  parts.push("all other bits known to be 0");
  const low = b.unknown[0];
  if (low > 0 && b.ones.every((i) => i >= low)) parts.push(`so the value is a multiple of ${2 ** low}`);
  return parts.join(", ");
}

/** "a" or "an" before a number read aloud (an 8-byte value, an 18-byte value). */
const article = (n: string): string => (/^8/.test(n) || n === "11" || n === "18" ? "an" : "a");

/** A sentence or two on what a register or stack-slot value means to the verifier. */
export function explain(reg: string, value: string): string {
  if (reg.startsWith("fp")) {
    return `Stack slot ${reg}, one character per byte from the highest address down: m is data of unknown value, 0 is zero, r is a spilled register, ? is never written.`;
  }
  if (/^-?\d+$/.test(value)) return `A scalar whose value is known exactly: ${value}.`;
  const v = parseValue(value);
  const a = v.attrs;
  switch (v.type) {
    case "ctx":
      return "Pointer to the program's context, struct xdp_md for XDP. Only the fields and offsets the program type allows may be read.";
    case "pkt_end":
      return "The packet's end (data_end). It may only be compared with packet pointers; it cannot be dereferenced.";
    case "pkt": {
      const off = a.off ?? "0";
      const r = a.r ?? "0";
      if (r === "0xfffffffffffffffe") return `Packet pointer at data + ${off}, known to lie beyond data_end on this branch (range BEYOND_PKT_END), so no access through it is allowed.`;
      if (r === "0xffffffffffffffff") return `Packet pointer at data + ${off}, known to be at or beyond data_end (range AT_PKT_END).`;
      if (r === "0") return `Packet pointer at data + ${off}. No bytes have been checked against data_end yet, so any load through it is rejected.`;
      return `Packet pointer at data + ${off}. Bytes data to data + ${r} are proven to lie before data_end, so a load of size s at offset k from this pointer is allowed when ${off} + k + s ≤ ${r}.`;
    }
    case "map_ptr":
      return `Pointer to the map ${a.map} itself (key size ${a.ks}, value size ${a.vs}). It can be passed to helpers but not dereferenced.`;
    case "map_value": {
      const base = `Pointer into ${article(a.vs)} ${a.vs}-byte value of map ${a.map}`;
      if (a.var_off) {
        const t = parseTnum(a.var_off);
        return `${base}, plus a variable offset between ${fmt(a.umin ?? a.smin ?? "0")} and ${fmt(a.umax ?? "?")} (${t ? describeTnum(t) : a.var_off}). Every access must stay within the ${a.vs} bytes for all offsets in that range.`;
      }
      return `${base}. Loads and stores must stay within those ${a.vs} bytes.`;
    }
    case "map_value_or_null":
      return `Result of a lookup in map ${a.map}: a pointer to ${article(a.vs)} ${a.vs}-byte value or NULL. It must be compared with 0 before use; id ${a.id} ties together copies of it so that one check refines them all.`;
    case "fp0":
      return "The frame pointer R10: the top of the program's 512-byte stack. It is read-only.";
    case "scalar": {
      if (!v.order.length) return "A scalar about which nothing is known: any 64-bit value.";
      const lo = fmt(a.umin ?? (a.smin && !a.smin.startsWith("-") ? a.smin : "0"));
      const hi = a.umax ? fmt(a.umax) : "2^64 − 1";
      const t = a.var_off ? parseTnum(a.var_off) : null;
      return `A scalar in the unsigned range ${lo} to ${hi}${t ? `; ${describeTnum(t)}` : ""}.`;
    }
  }
  if (/^fp-\d+$/.test(value)) return `A pointer into the stack, ${value.slice(2)} bytes below the frame pointer.`;
  return value;
}

/** The registers and slots a state shows, in R0..R10 then stack order. */
export function orderedKeys(regs: Regs): string[] {
  const k = Object.keys(regs);
  const rank = (x: string) => (x.startsWith("R") ? Number(x.slice(1)) : 100 - Number(x.slice(2)));
  return k.sort((a, b) => rank(a) - rank(b));
}

/** The live registers before an instruction, from the listing column (".12......." -> r1, r2). */
export function liveRegs(col: string): string[] {
  return [...col].filter((c) => c !== ".").map((c) => `r${c}`);
}
