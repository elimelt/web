// The other way round: x86-64 bytes to text, for the instructions that the
// kernel's JIT uses in these figures. Written apart from jit.mjs and checked
// against objdump, so an error in one can't hide in the other.

/** What a byte is for: naming the operation, naming registers, or a number. */
export type Role = "op" | "reg" | "num";
export interface X86 {
  bytes: [Role, number][];
  text: string;
}

const R64 = ["rax", "rcx", "rdx", "rbx", "rsp", "rbp", "rsi", "rdi", "r8", "r9", "r10", "r11", "r12", "r13", "r14", "r15"];
const R32 = R64.map((r, i) => (i < 8 ? r.replace("r", "e") : `${r}d`));
const R16 = R64.map((r, i) => (i < 8 ? r.slice(1) : `${r}w`));
const R8 = ["al", "cl", "dl", "bl", "spl", "bpl", "sil", "dil", ...R64.slice(8).map((r) => `${r}b`)];

const GROUP1 = ["add", "or", "adc", "sbb", "and", "sub", "xor", "cmp"];
const SHIFTS = ["rol", "ror", "rcl", "rcr", "shl", "shr", "", "sar"];
const JCC = ["jo", "jno", "jb", "jae", "je", "jne", "jbe", "ja", "js", "jns", "jp", "jnp", "jl", "jge", "jle", "jg"];

const signed = (n: number): string => (n < 0 ? `-0x${(-n).toString(16)}` : `0x${n.toString(16)}`);

/** The first instruction in the bytes from `at`. Jump targets are counted from the end of the jump. */
export function decodeOne(code: number[], at = 0): X86 {
  const bytes: [Role, number][] = [];
  const take = (role: Role): number => {
    const b = code[at++];
    if (b === undefined) throw new Error("the bytes end inside an instruction");
    bytes.push([role, b]);
    return b;
  };
  const number = (size: number): number => {
    let n = 0;
    for (let i = 0; i < size; i++) n |= take("num") << (8 * i);
    return size === 1 ? (n << 24) >> 24 : n;
  };
  const done = (text: string): X86 => ({ bytes, text });

  if (code[at] === 0xc4) {
    // VEX, three bytes: the BMI2 shifts
    take("reg");
    const a = take("reg"), b = take("reg");
    if (take("op") !== 0xf7) throw new Error("unknown VEX instruction");
    const m = take("reg");
    const reg = ((m >> 3) & 7) | (a & 0x80 ? 0 : 8), rm = (m & 7) | (a & 0x20 ? 0 : 8), count = ~(b >> 3) & 15;
    const names = b & 0x80 ? R64 : R32;
    return done(`${["", "shlx", "sarx", "shrx"][b & 3]} ${names[reg]},${names[rm]},${names[count]}`);
  }

  let rex = 0;
  if (code[at] >> 4 === 4) rex = take("reg");
  const wide = (rex & 8) !== 0;
  const R = wide ? R64 : R32;
  const w = code[at];
  // An opcode with the register in its low bits names both.
  const op = take("op");
  const low = (op & 7) | (rex & 1 ? 8 : 0);

  let reg = 0, digit = 0;
  const place = (names: string[], width: string): string => {
    const m = take("reg");
    digit = (m >> 3) & 7;
    reg = digit | (rex & 4 ? 8 : 0);
    const rm = (m & 7) | (rex & 1 ? 8 : 0), mode = m >> 6;
    if (mode === 3) return names[rm];
    if ((m & 7) === 4 || (mode === 0 && (m & 7) === 5)) throw new Error("address form not used here");
    const off = mode === 0 ? 0 : number(mode === 1 ? 1 : 4);
    return `${width} PTR [${R64[rm]}${mode === 0 ? "" : off < 0 ? signed(off) : `+${signed(off)}`}]`;
  };
  const word = wide ? "QWORD" : "DWORD";
  const jump = (name: string, size: number) => {
    const d = number(size);
    return done(`${name} ${d < 0 ? signed(d) : `+${signed(d)}`}`);
  };

  if (op === 0x0f) {
    const second = take("op");
    if (second >> 4 === 8) return jump(JCC[second & 15], 4);
    if (second === 0xaf) {
      const rm = place(R, word);
      return done(`imul ${R[reg]},${rm}`);
    }
    if (second === 0xb6 || second === 0xb7) {
      const rm = second === 0xb6 ? place(R8, "BYTE") : place(R16, "WORD");
      return done(`movzx ${R[reg]},${rm}`);
    }
    if (second === 0x1f) {
      for (let left = { 0x44: 2, 0x40: 1 }[take("num")] ?? 0; left > 0; left--) take("num");
      return done("nop");
    }
  }
  if (op < 0x40 && (op & 7) === 1) {
    const rm = place(R, word);
    return done(`${GROUP1[op >> 3]} ${rm},${R[reg]}`);
  }
  if (op < 0x40 && (op & 7) === 5) return done(`${GROUP1[op >> 3]} ${R[0]},${immediate(number(4))}`);
  if (op >> 3 === 0x50 >> 3) return done(`push ${R64[low]}`);
  if (op >> 3 === 0x58 >> 3) return done(`pop ${R64[low]}`);
  if (op >> 4 === 7) return jump(JCC[op & 15], 1);
  if (op >> 3 === 0xb8 >> 3 && wide) {
    const eight = Array.from({ length: 8 }, () => hex(take("num")));
    return done(`movabs ${R64[low]},0x${eight.reverse().join("").replace(/^0+(?=.)/, "")}`);
  }
  if (op >> 3 === 0xb8 >> 3) return done(`mov ${R32[low]},${immediate(number(4), false)}`);
  if (op === 0x81 || op === 0x83) {
    const rm = place(R, word);
    return done(`${GROUP1[digit]} ${rm},${immediate(number(op === 0x83 ? 1 : 4))}`);
  }
  if (op === 0xc1 || op === 0xd1 || op === 0xd3) {
    const rm = place(R, word);
    return done(`${SHIFTS[digit]} ${rm},${op === 0xc1 ? signed(number(1)) : op === 0xd1 ? "1" : "cl"}`);
  }
  if (op === 0x85 || op === 0x89) {
    const rm = place(R, word);
    return done(`${op === 0x85 ? "test" : "mov"} ${rm},${R[reg]}`);
  }
  if (op === 0x8b) {
    const rm = place(R, word);
    return done(`mov ${R[reg]},${rm}`);
  }
  if (op === 0xc7) {
    const rm = place(R, word);
    return done(`mov ${rm},${immediate(number(4))}`);
  }
  if (op === 0xf7) {
    const rm = place(R, word);
    if (digit === 2) return done(`not ${rm}`);
    if (digit === 6) return done(`div ${rm}`);
  }
  if (op === 0xff) {
    const rm = place(R, word);
    if (digit < 2) return done(`${digit ? "dec" : "inc"} ${rm}`);
  }
  if (op === 0xe9) return jump("jmp", 4);
  if (op === 0xeb) return jump("jmp", 1);
  if (op === 0xc3) return done("ret");
  if (op === 0xc9) return done("leave");
  throw new Error(`unknown opcode ${w.toString(16)}`);

  /** Negative constants are written as such where the processor extends them to 64 bits. */
  function immediate(n: number, extended = true): string {
    return extended ? signed(n) : `0x${(n >>> 0).toString(16)}`;
  }
}

export function disassemble(code: number[]): X86[] {
  const out: X86[] = [];
  for (let at = 0; at < code.length; ) {
    const one = decodeOne(code, at);
    out.push(one);
    at += one.bytes.length;
  }
  return out;
}

export const hex = (n: number): string => n.toString(16).padStart(2, "0");
export const unhex = (s: string): number[] => (s.match(/../g) ?? []).map((x) => parseInt(x, 16));
