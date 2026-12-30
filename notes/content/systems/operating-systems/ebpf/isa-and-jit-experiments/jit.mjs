// A compiler from BPF to x86-64 for everyday instructions. It writes the same
// bytes as Linux 7.4: isa-and-jit.test.ts compares them with images the kernel made.
//
// An instruction is an object: { op: "+=", d: 1, s: 2 } is r1 += r2, k in place
// of s is a constant, w: 0 makes it 32-bit, and off is a jump's distance.

// r0 to r10, by the numbers x86-64 gives its registers
const X86 = [0, 7, 6, 2, 1, 8, 3, 13, 14, 15, 5];

// each operation, by the number x86-64 gives it
const OPCODE = {
  "+=": 0x01, "|=": 0x09, "&=": 0x21, "-=": 0x29,
  "^=": 0x31, "if": 0x39, "=": 0x89,
};

// w is 1 for 64 bits; r and b are the registers' fourth bits
const prefix = (w, r, b) =>
  0x40 | w << 3 | (r >> 3) << 2 | b >> 3;

// their other three bits; mode 3 is register to register
const operands = (mode, r, b) =>
  mode << 6 | (r & 7) << 3 | b & 7;

export function registers({ op, d, s, w = 1 }) {
  const dst = X86[d], src = X86[s];
  const first = prefix(w, src, dst);
  return [
    ...(first === 0x40 ? [] : [first]),
    OPCODE[op],
    operands(3, src, dst),
  ];
}

// ---- Jumps, and the loop that finds their sizes

const CONDITION = {
  "==": 0x74, "!=": 0x75, ">": 0x77, "<": 0x72, ">=": 0x73, "<=": 0x76,
  "s>": 0x7f, "s<": 0x7c, "s>=": 0x7d, "s<=": 0x7e,
};

export function jump(condition, distance) {
  if (distance >= -128 && distance <= 127)
    return [condition, distance & 255];
  return [0x0f, condition + 16, ...bytes(distance)];
}

export function compile(program, guess = 64) {
  const size = program.map(() => guess);
  for (let pass = 1; ; pass++) {
    const before = String(size);
    const code = program.map((insn, i) => {
      const x86 = translate(insn, distance(insn, i, size));
      if (pass > 15) fill(x86, size[i]);
      size[i] = x86.length;
      return x86;
    });
    if (String(size) === before) return { code, pass };
  }
}

// the bytes between the end of jump i and its target
function distance({ off = 0 }, i, size) {
  const sum = (from, to) =>
    size.slice(from, to).reduce((a, b) => a + b, 0);
  return off < 0
    ? -sum(i + 1 + off, i + 1)
    : sum(i + 1, i + 1 + off);
}

// After 15 passes nothing may shrink any more: a jump that would is filled
// up with a nop, so that the program is sure to settle.
function fill(x86, size) {
  const short = size - x86.length;
  if (short === 4) x86.splice(-2, 0, 0x0f, 0x1f, 0x40, 0x00);
  if (short === 3) x86.unshift(0x0f, 0x1f, 0x00);
}

// ---- The rest: which form an instruction takes

export function translate(insn, distance = 0) {
  const { op, d, s, k } = insn;
  if (op === "load" || op === "store") return memory(insn);
  if (op === "exit") return [...(insn.saved ?? []).flatMap(pop), 0xc9, 0xc3];
  if (op === "goto") {
    if (distance === 0) return [];
    if (distance >= -128 && distance <= 127) return [0xeb, distance & 255];
    return [0xe9, ...bytes(distance)];
  }
  if (op === "if") return [...compare(insn), ...jump(condition(insn), distance)];
  if (s !== undefined) return op === "=" && d === s && insn.w !== 0 ? [] : registers(insn);
  return op in SHIFT ? shift(insn) : constant(insn, k);
}

const bytes = (n) => [n & 255, n >> 8 & 255, n >> 16 & 255, n >> 24 & 255];
const small = (n) => n >= -128 && n <= 127;
const pop = (r) => (X86[r] > 7 ? [0x41, 0x58 | X86[r] & 7] : [0x58 | X86[r]]);

// a prefix that says nothing is left out
const some = (first) => (first === 0x40 ? [] : [first]);

const LOAD = { 1: [0x0f, 0xb6], 2: [0x0f, 0xb7], 4: [0x8b], 8: [0x8b] };

function memory({ op, d, s, size, off = 0 }) {
  const [value, base] = op === "load" ? [X86[d], X86[s]] : [X86[s], X86[d]];
  const opcode = op === "load" ? LOAD[size] : [0x89];
  // rbp and r13 as a base always take an offset, even one of zero
  const mode = off === 0 && (base & 7) !== 5 ? 0 : small(off) ? 1 : 2;
  const tail = [[], [off & 255], bytes(off)][mode];
  return [...some(prefix(size === 8 ? 1 : 0, value, base)), ...opcode, operands(mode, value, base), ...tail];
}

const SHIFT = { "<<=": 4, ">>=": 5, "s>>=": 7 };

function shift({ op, d, k, w = 1 }) {
  if (op === "<<=" && k === 1) return registers({ op: "+=", d, s: d, w });
  const x = X86[d];
  return [...some(prefix(w, 0, x)), k === 1 ? 0xd1 : 0xc1, operands(3, SHIFT[op], x), ...(k === 1 ? [] : [k])];
}

// Constants have shorter forms, and the kernel looks for the shortest.
function constant({ op, d, w = 1 }, k) {
  const x = X86[d];
  if (op === "=") {
    if (k === 0) return registers({ op: "^=", d, s: d, w: 0 });
    if (k < 0 && w) return [prefix(1, 0, x), 0xc7, operands(3, 0, x), ...bytes(k)];
    return [...some(prefix(0, 0, x)), 0xb8 | x & 7, ...bytes(k)];
  }
  if (op === "&=" && (k === 0xff || k === 0xffff)) {
    // sil and dil, the low bytes of rsi and rdi, need a prefix to be named at all
    const first = prefix(0, x, x);
    return [...(k === 0xff && x > 3 && x < 8 ? [first] : some(first)), 0x0f, k === 0xff ? 0xb6 : 0xb7, operands(3, x, x)];
  }
  if (op === "^=" && k === -1) return [...some(prefix(w, 0, x)), 0xf7, operands(3, 2, x)];
  if (op === "&=" && k >= 0) w = 0;
  if (k === 128 && (op === "+=" || op === "-=")) [op, k] = [op === "+=" ? "-=" : "+=", -128];
  const first = some(prefix(w, 0, x));
  if ((op === "+=" || op === "-=") && Math.abs(k) === 1) return [...first, 0xff, operands(3, (op === "+=") === (k === 1) ? 0 : 1, x)];
  return withConstant(OPCODE[op], first, x, k);
}

// The opcode's middle three bits name the operation once more.
function withConstant(opcode, first, x, k) {
  if (small(k)) return [...first, 0x83, operands(3, opcode >> 3, x), k & 255];
  if (x === 0) return [...first, opcode + 4, ...bytes(k)];
  return [...first, 0x81, operands(3, opcode >> 3, x), ...bytes(k)];
}

// x < 1 is x <= 0, and a comparison with 0 is shorter. The same goes for 128,
// -1 and -129, next to a constant that fits in a byte.
function nudge({ test, k }) {
  const down = { "<": "<=", ">=": ">", "s<": "s<=", "s>=": "s>" };
  const up = { ">": ">=", "<=": "<", "s>": "s>=", "s<=": "s<" };
  if ((k === 1 || k === 128) && test in down) return [down[test], k - 1];
  if ((k === -129 || (k === -1 && test[0] === "s")) && test in up) return [up[test], k + 1];
  return [test, k];
}

const condition = (insn) => CONDITION[insn.k === undefined ? insn.test : nudge(insn)[0]];

function compare({ d, s, w = 1, test, k }) {
  if (s !== undefined) return registers({ op: "if", d, s, w });
  const x = X86[d], c = nudge({ test, k })[1];
  if (c === 0) return [...some(prefix(w, x, x)), 0x85, operands(3, x, x)];
  return withConstant(OPCODE["if"], some(prefix(w, 0, x)), x, c);
}
