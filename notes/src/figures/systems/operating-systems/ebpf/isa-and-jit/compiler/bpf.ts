// BPF instructions as text, or as the 8 bytes the kernel is given, into the
// objects that jit.mjs translates.

export interface Insn {
  op: string;
  d?: number;
  s?: number;
  k?: number;
  /** 0 for the 32-bit form, which bpftool writes with w1 in place of r1. */
  w?: number;
  size?: number;
  off?: number;
  test?: string;
  /** Registers the program has to give back before it returns, last saved first. */
  saved?: number[];
}

const ALU: Record<number, string> = { 0x0: "+=", 0x1: "-=", 0x4: "|=", 0x5: "&=", 0x6: "<<=", 0x7: ">>=", 0xa: "^=", 0xb: "=", 0xc: "s>>=" };
const JMP: Record<number, string> = { 0x1: "==", 0x2: ">", 0x3: ">=", 0x5: "!=", 0x6: "s>", 0x7: "s>=", 0xa: "<", 0xb: "<=", 0xc: "s<", 0xd: "s<=" };
const SIZE: Record<number, number> = { 0x00: 4, 0x08: 2, 0x10: 1, 0x18: 8 };


/** The kernel's image has one way out: a second exit jumps to the first. */
export function finish(program: Insn[]): Insn[] {
  const used = new Set(program.flatMap((p) => [p.d, p.s]));
  const saved = [9, 8, 7, 6].filter((r) => used.has(r));
  const first = program.findIndex((p) => p.op === "exit");
  return program.map((p, i) => (p.op !== "exit" ? p : i === first ? { ...p, saved } : { op: "goto", off: first - i - 1 }));
}

export function decode(hex: string): Insn[] {
  const b = hex.match(/../g)!.map((x) => parseInt(x, 16));
  const out: Insn[] = [];
  for (let i = 0; i < b.length; i += 8) {
    const code = b[i], d = b[i + 1] & 15, s = b[i + 1] >> 4;
    const off = ((b[i + 2] | (b[i + 3] << 8)) << 16) >> 16;
    const k = b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24);
    const kind = code & 7, high = code >> 4, from = code & 8 ? { s } : { k };
    if (code === 0x95) out.push({ op: "exit" });
    else if (code === 0x05) out.push({ op: "goto", off });
    else if ((kind === 7 || kind === 4) && ALU[high]) out.push({ op: ALU[high], d, ...from, w: kind === 7 ? 1 : 0 });
    else if ((kind === 5 || kind === 6) && JMP[high]) out.push({ op: "if", test: JMP[high], d, ...from, off, w: kind === 5 ? 1 : 0 });
    else if (kind === 1 && code >> 5 === 3) out.push({ op: "load", size: SIZE[code & 0x18], d, s, off });
    else if (code === 0x7b) out.push({ op: "store", size: 8, d, s, off });
    else throw new Error(`no translation for opcode ${code.toString(16)}`);
  }
  return finish(out);
}

const NUMBER = "(-?(?:0x[0-9a-f]+|\\d+))";
const LINES: [RegExp, (m: RegExpMatchArray) => Insn][] = [
  [/^exit$/, () => ({ op: "exit" })],
  [/^goto (?:pc)?([+-]\d+)$/, (m) => ({ op: "goto", off: Number(m[1]) })],
  [new RegExp(`^if ([rw])(\\d+) (s?[<>]=?|[=!]=) (?:([rw])(\\d+)|${NUMBER}) goto (?:pc)?([+-]\\d+)$`), (m) => ({ op: "if", test: m[3], d: reg(m[2]), ...operand(m[1], m[4], m[5], m[6]), off: Number(m[7]) })],
  [/^([rw])(\d+) = \*\(u(8|16|32|64) ?\*\) ?\(r(\d+)(?: ?([+-]) ?(\d+))?\)$/, (m) => ({ op: "load", size: Number(m[3]) / 8, d: reg(m[2]), s: reg(m[4]), off: Number(`${m[5] ?? ""}${m[6] ?? 0}`) })],
  [/^\*\(u64 ?\*\) ?\(r(\d+)(?: ?([+-]) ?(\d+))?\) = r(\d+)$/, (m) => ({ op: "store", size: 8, d: reg(m[1]), off: Number(`${m[2] ?? ""}${m[3] ?? 0}`), s: reg(m[4]) })],
  [new RegExp(`^([rw])(\\d+) ((?:s>>|<<|>>|[-+|&^])?=) (?:([rw])(\\d+)|${NUMBER})$`), (m) => ({ op: m[3], d: reg(m[2]), ...operand(m[1], m[4], m[5], m[6]) })],
];

function reg(n: string): number {
  if (Number(n) > 10) throw new Error(`BPF has no register ${n}: they are r0 to r10`);
  return Number(n);
}

function operand(kind: string, other: string | undefined, s: string | undefined, k: string | undefined): Partial<Insn> {
  if (other && other !== kind) throw new Error("both registers are r, for 64 bits, or w, for 32");
  const w = kind === "r" ? 1 : 0;
  if (s !== undefined) return { s: reg(s), w };
  const n = k!.startsWith("-") ? -Number(k!.slice(1)) : Number(k);
  if (n < -(2 ** 31) || n >= 2 ** 32) throw new Error("a constant has 32 bits");
  return { k: n | 0, w };
}

/** One line of a program, or an error that says what is wrong with it. */
export function parse(line: string): Insn {
  const text = line.replace(/(\/\/|#|;).*$/, "").trim().replace(/\s+/g, " ").toLowerCase()
    // "r1+=r2" is as good as "r1 += r2"
    .replace(/^([rw]\d+|\*\([^=]*\)) ?((?:s>>|<<|>>|[-+|&^*/%])?=) ?(?=[^= ])/, "$1 $2 ");
  for (const [form, make] of LINES) {
    const m = text.match(form);
    if (!m) continue;
    const p = make(m);
    const writes = p.op !== "if" && p.op !== "goto" && p.op !== "exit" && p.op !== "store";
    if (writes && p.d === 10) throw new Error("r10 is the frame pointer, and only the kernel sets it");
    if ((p.op.endsWith("<=") || p.op.endsWith(">>=") || p.op === "<<=") && p.op !== "if") {
      if (p.s !== undefined) throw new Error("shifts by a register are left out: the next figure shows their code");
      if (p.k! < 0 || p.k! > (p.w ? 63 : 31)) throw new Error(`shifts by 0 to ${p.w ? 63 : 31}`);
    }
    return p;
  }
  if (/[*/%]=/.test(text)) throw new Error("multiplication and division are left out: the next figure shows their code");
  throw new Error("not an instruction this compiler supports");
}
