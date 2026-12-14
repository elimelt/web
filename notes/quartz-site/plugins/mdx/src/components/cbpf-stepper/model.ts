// A classic BPF (cBPF) interpreter with the semantics of Linux's
// sk_run_filter, as kept in Documentation/networking/filter.rst: an
// accumulator A, an index register X, 16 words of scratch memory M[], loads
// from the packet in network byte order, forward-only jumps, and a return
// value that is the number of bytes to accept (0 drops the packet). A load
// past the end of the packet ends the program with 0. The disassembler
// prints instructions the way `tcpdump -d` does, so the tests can compare
// the two. No DOM access: the tests and render.ts run this in Node.

export type Insn = [code: number, jt: number, jf: number, k: number];

export interface Step {
  pc: number;
  /** Registers after the instruction. */
  a: number;
  x: number;
  /** Packet bytes the instruction read, as [offset, length]. */
  read: [number, number] | null;
  /** For a conditional jump, whether the condition held. */
  taken: boolean | null;
  /** The next pc, or null when the program returned. */
  next: number | null;
  /** Set on the last step. */
  ret: number | null;
  /** Set when the program ended because a load fell outside the packet. */
  outOfBounds: boolean;
}

const CLASS = ["ld", "ldx", "st", "stx", "alu", "jmp", "ret", "misc"] as const;
const SIZE: Record<number, [string, number]> = { 0x00: ["", 4], 0x08: ["h", 2], 0x10: ["b", 1] };
const ALU = ["add", "sub", "mul", "div", "or", "and", "lsh", "rsh", "neg", "mod", "xor"];
const JMP: Record<number, string> = { 0x00: "ja", 0x10: "jeq", 0x20: "jgt", 0x30: "jge", 0x40: "jset" };

const hex = (k: number): string => `#0x${(k >>> 0).toString(16)}`;

/** One instruction as `tcpdump -d` prints it, without the "(000) " prefix. */
export function disasm(insn: Insn, pc: number): string {
  const [code, jt, jf, k] = insn;
  const cls = CLASS[code & 7];
  const size = code & 0x18, mode = code & 0xe0, src = code & 0x08;
  const pad = (op: string, arg: string) => `${op.padEnd(8)} ${arg}`;
  const jump = (op: string, arg: string) => `${op.padEnd(8)} ${arg.padEnd(16)} jt ${pc + 1 + jt}\tjf ${pc + 1 + jf}`;
  switch (cls) {
    case "ld": {
      const [sfx, n] = SIZE[size] ?? ["", 4];
      if (mode === 0x00) return pad("ld", `#0x${k.toString(16)}`);
      if (mode === 0x20) return pad(`ld${sfx}`, `[${k}]`);
      if (mode === 0x40) return pad(`ld${sfx}`, `[x + ${k}]`);
      if (mode === 0x60) return pad("ld", `M[${k}]`);
      if (mode === 0x80) return pad("ld", "#pktlen");
      return pad(`ld${sfx}`, `?${n}`);
    }
    case "ldx":
      if (mode === 0x00) return pad("ldx", `#0x${k.toString(16)}`);
      if (mode === 0x60) return pad("ldx", `M[${k}]`);
      if (mode === 0x80) return pad("ldx", "#pktlen");
      if (mode === 0xa0) return pad("ldxb", `4*([${k}]&0xf)`);
      return pad("ldx", "?");
    case "st":
      return pad("st", `M[${k}]`);
    case "stx":
      return pad("stx", `M[${k}]`);
    case "alu": {
      const op = ALU[(code & 0xf0) >> 4] ?? "alu?";
      if (op === "neg") return pad("neg", "");
      return pad(op, src ? "x" : hex(k));
    }
    case "jmp": {
      const op = JMP[code & 0xf0] ?? "j?";
      if (op === "ja") return pad("ja", `${pc + 1 + k}`);
      return jump(op, src ? "x" : hex(k));
    }
    case "ret":
      return pad("ret", (code & 0x18) === 0x10 ? "a" : `#${k}`);
    default:
      return pad((code & 0x80) ? "txa" : "tax", "");
  }
}

/** Runs the program over packet bytes and returns every executed step. */
export function run(prog: Insn[], pkt: Uint8Array): Step[] {
  let a = 0, x = 0, pc = 0;
  const mem = new Uint32Array(16);
  const steps: Step[] = [];
  const load = (off: number, n: number): number | null => {
    if (off < 0 || off + n > pkt.length) return null;
    let v = 0;
    for (let i = 0; i < n; i++) v = (v * 256 + pkt[off + i]) >>> 0;
    return v;
  };
  for (let guard = 0; guard < 4096 && pc < prog.length; guard++) {
    const [code, jt, jf, k] = prog[pc];
    const cls = CLASS[code & 7];
    const size = code & 0x18, mode = code & 0xe0, src = code & 0x08;
    const step: Step = { pc, a, x, read: null, taken: null, next: pc + 1, ret: null, outOfBounds: false };
    const stop = (value: number, oob = false) => {
      Object.assign(step, { a, x, next: null, ret: value >>> 0, outOfBounds: oob });
      steps.push(step);
    };
    if (cls === "ld" || cls === "ldx") {
      const n = SIZE[size]?.[1] ?? 4;
      let v: number | null;
      if (mode === 0x00) v = k >>> 0;
      else if (mode === 0x60) v = mem[k & 15];
      else if (mode === 0x80) v = pkt.length;
      else if (mode === 0x20 || mode === 0x40) {
        const off = mode === 0x20 ? k : (x + k) >>> 0;
        step.read = [off, n];
        v = load(off, n);
      } else {
        // ldxb 4*([k]&0xf): the IPv4 header length idiom
        step.read = [k, 1];
        const b = load(k, 1);
        v = b === null ? null : (b & 0xf) * 4;
      }
      if (v === null) { stop(0, true); return steps; }
      if (cls === "ld") a = v; else x = v;
    } else if (cls === "st") mem[k & 15] = a;
    else if (cls === "stx") mem[k & 15] = x;
    else if (cls === "alu") {
      const b = src ? x : k >>> 0;
      const op = ALU[(code & 0xf0) >> 4];
      if ((op === "div" || op === "mod") && b === 0) { stop(0); return steps; }
      a = (op === "add" ? a + b : op === "sub" ? a - b : op === "mul" ? Math.imul(a, b) : op === "div" ? Math.floor(a / b)
        : op === "or" ? a | b : op === "and" ? a & b : op === "lsh" ? a << (b & 31) : op === "rsh" ? a >>> (b & 31)
        : op === "neg" ? -a : op === "mod" ? a % b : a ^ b) >>> 0;
    } else if (cls === "jmp") {
      const op = JMP[code & 0xf0];
      if (op === "ja") step.next = pc + 1 + k;
      else {
        const b = src ? x : k >>> 0;
        const c = op === "jeq" ? a === b : op === "jgt" ? a > b : op === "jge" ? a >= b : (a & b) !== 0;
        step.taken = c;
        step.next = pc + 1 + (c ? jt : jf);
      }
    } else if (cls === "ret") {
      stop((code & 0x18) === 0x10 ? a : k);
      return steps;
    } else {
      if (code & 0x80) a = x; else x = a;
    }
    step.a = a;
    step.x = x;
    steps.push(step);
    pc = step.next!;
  }
  return steps;
}

export const bytesOf = (hexs: string): Uint8Array => Uint8Array.from(hexs.match(/../g) ?? [], (h) => parseInt(h, 16));

export interface Region { name: string; from: number; to: number; cls: "eth" | "net" | "tr" | "data" }

/** The header regions of an Ethernet frame, for shading the hex dump. */
export function regions(pkt: Uint8Array): Region[] {
  const out: Region[] = [{ name: "Ethernet", from: 0, to: 14, cls: "eth" }];
  if (pkt.length < 14) return out;
  const type = (pkt[12] << 8) | pkt[13];
  let l4 = -1, proto = -1, netName = "";
  if (type === 0x0800 && pkt.length >= 34) {
    const ihl = (pkt[14] & 0xf) * 4;
    out.push({ name: ihl > 20 ? "IPv4 with options" : "IPv4", from: 14, to: 14 + ihl, cls: "net" });
    const frag = ((pkt[20] << 8) | pkt[21]) & 0x1fff;
    proto = pkt[23];
    l4 = frag ? -1 : 14 + ihl;
    netName = "IPv4";
  } else if (type === 0x86dd && pkt.length >= 54) {
    out.push({ name: "IPv6", from: 14, to: 54, cls: "net" });
    proto = pkt[20];
    l4 = 54;
    netName = "IPv6";
  } else if (type === 0x0806) {
    out.push({ name: "ARP", from: 14, to: Math.min(pkt.length, 42), cls: "net" });
  }
  if (l4 > 0) {
    const len = proto === 17 ? 8 : proto === 6 ? ((pkt[l4 + 12] >> 4) * 4) : proto === 1 ? 8 : 0;
    const name = proto === 17 ? "UDP" : proto === 6 ? "TCP" : proto === 1 ? "ICMP" : "";
    if (len) out.push({ name, from: l4, to: Math.min(pkt.length, l4 + len), cls: "tr" });
    if (l4 + len < pkt.length) out.push({ name: "payload", from: l4 + len, to: pkt.length, cls: "data" });
  } else if (netName) {
    const end = out[out.length - 1].to;
    if (end < pkt.length) out.push({ name: "fragment data", from: end, to: pkt.length, cls: "data" });
  }
  return out;
}

/** The header field a load at off reads, named for this packet's protocols. */
export function fieldAt(pkt: Uint8Array, off: number, n: number): string {
  if (off === 12 && n === 2) return "the EtherType";
  const type = (pkt[12] << 8) | pkt[13];
  if (type === 0x86dd) {
    if (off === 20 && n === 1) return "the IPv6 next-header field";
    if (off === 54 + 2 && n === 2) return "the UDP destination port, if a UDP header follows the 40-byte IPv6 header";
  }
  if (type === 0x0800) {
    const ihl = (pkt[14] & 0xf) * 4;
    if (off === 14 && n === 1) return "the IPv4 version and header length byte";
    if (off === 23 && n === 1) return "the IPv4 protocol field";
    if (off === 20 && n === 2) return "the IPv4 flags and fragment offset";
    if (off === 14 + ihl + 2 && n === 2) return "the UDP destination port";
  }
  return `${n} byte${n > 1 ? "s" : ""} at offset ${off}`;
}

/** A sentence describing what one executed step did. */
export function explain(prog: Insn[], pkt: Uint8Array, s: Step, prev: Step | null): string {
  const [code, , , k] = prog[s.pc];
  const cls = CLASS[code & 7];
  const h = (v: number) => `0x${(v >>> 0).toString(16)}`;
  if (s.outOfBounds && s.read) return `The load reads ${s.read[1]} byte${s.read[1] > 1 ? "s" : ""} at offset ${s.read[0]}, past the end of the ${pkt.length}-byte packet, so the program ends and returns 0.`;
  if (s.ret !== null) return s.ret ? `The program returns ${s.ret}: the socket accepts the packet and copies at most ${s.ret.toLocaleString("en-US")} bytes of it.` : "The program returns 0: the socket drops the packet.";
  if (cls === "ld" && s.read) return `A = ${fieldAt(pkt, s.read[0], s.read[1])}, ${h(s.a)}.`;
  if (cls === "ldx" && s.read) return `X = 4 × (low 4 bits of byte ${k}) = ${s.x}, the IPv4 header length in bytes. The next load is relative to X.`;
  if (cls === "jmp" && s.taken !== null) {
    const op = JMP[code & 0xf0];
    const cmp = op === "jset" ? `A & ${h(k)} = ${h((s.a & k) >>> 0)}, ${s.taken ? "nonzero" : "zero"}` : `A = ${h(s.a)} ${s.taken ? "is" : "is not"} ${op === "jeq" ? "equal to" : op === "jgt" ? "greater than" : "at least"} ${h(k)}`;
    return `${cmp}, so control goes to instruction ${s.next}.`;
  }
  return prev ? "A and X are updated." : "";
}
