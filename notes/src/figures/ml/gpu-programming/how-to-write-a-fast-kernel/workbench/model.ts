// The slow transpose with its two index lines open to editing: what one warp
// asks of global memory, what the whole launch costs under the documented
// rule, and whether the edited kernel still transposes. No DOM.
//
// The rule: a warp's accesses are served in as many 32-byte sectors as cover
// the addresses its lanes touch (CUDA Programming Guide, "Coalesced global
// memory access"). Expressions are parsed into closures, never evaluated as code.

export const N = 8192;
export const THREADS = 1024;
export const LANES = 32;
/** Floats in a 32-byte sector. */
export const PER_SECTOR = 8;
const ITERATIONS = N / THREADS;

export const VARS = ["threadIdx.x", "blockIdx.x", "blockDim.x", "N", "j"] as const;
export type Var = (typeof VARS)[number];
export type Env = Record<Var, number>;
export type Fn = (env: Env) => number;

export class ParseError extends Error {}

/**
 * A subexpression and its C type. CUDA's thread and block indices are
 * unsigned int, the rest is int, and an operation with an unsigned side is
 * unsigned: (threadIdx.x - 1) % 1024 is 1023 in thread 0.
 */
interface Typed {
  f: Fn;
  unsigned: boolean;
}

const some = (b: number): number => {
  if (b === 0) throw new RangeError("division by zero");
  return b;
};

function binary(op: string, l: Typed, r: Typed): Typed {
  const unsigned = l.unsigned || r.unsigned;
  const a = l.f;
  const b = r.f;
  if (unsigned) {
    const fs: Record<string, Fn> = {
      "+": (env) => (a(env) + b(env)) >>> 0,
      "-": (env) => (a(env) - b(env)) >>> 0,
      "*": (env) => Math.imul(a(env), b(env)) >>> 0,
      "/": (env) => Math.trunc((a(env) >>> 0) / some(b(env) >>> 0)),
      "%": (env) => (a(env) >>> 0) % some(b(env) >>> 0),
    };
    return { f: fs[op], unsigned };
  }
  const fs: Record<string, Fn> = {
    "+": (env) => (a(env) + b(env)) | 0,
    "-": (env) => (a(env) - b(env)) | 0,
    "*": (env) => Math.imul(a(env), b(env)),
    "/": (env) => (a(env) / some(b(env))) | 0,
    "%": (env) => (a(env) % some(b(env))) | 0,
  };
  return { f: fs[op], unsigned };
}

/** Parses an expression over VARS with + - * / % and parentheses. The value is what an int holds after `int x = ...`. */
export function parse(src: string, allowed: readonly string[] = VARS): Fn {
  const toks = src.match(/\s*([A-Za-z_][A-Za-z_0-9]*(?:\.[xy])?|\d+|[-+*/%()]|\S)/g)?.map((t) => t.trim()) ?? [];
  let i = 0;
  const peek = () => toks[i];
  const next = () => toks[i++];
  const atom = (): Typed => {
    const t = next();
    if (t === undefined) throw new ParseError("expression ends early");
    if (t === "(") {
      const e = sum();
      if (next() !== ")") throw new ParseError("missing )");
      return e;
    }
    if (t === "-") {
      return binary("-", { f: () => 0, unsigned: false }, atom());
    }
    if (/^\d+$/.test(t)) {
      const v = Number(t);
      if (v > 0x7fffffff) throw new ParseError(`${t} doesn’t fit an int`);
      return { f: () => v, unsigned: false };
    }
    if (allowed.includes(t)) {
      const name = t as Var;
      return { f: (env) => env[name], unsigned: t.includes(".") };
    }
    if (/^[A-Za-z_]/.test(t)) throw new ParseError(`unknown name ${t}`);
    throw new ParseError(`unexpected ${t}`);
  };
  const product = (): Typed => {
    let left = atom();
    while (peek() === "*" || peek() === "/" || peek() === "%") left = binary(next(), left, atom());
    return left;
  };
  const sum = (): Typed => {
    let left = product();
    while (peek() === "+" || peek() === "-") left = binary(next(), left, product());
    return left;
  };
  if (!toks.length) throw new ParseError("empty");
  const { f } = sum();
  if (i < toks.length) throw new ParseError(`unexpected ${toks[i]}`);
  return (env) => f(env) | 0;
}

// ---- The kernel -------------------------------------------------------------

export interface Source {
  row: string;
  col: string;
}

/** The slow kernel, and the edits the text names. All run on transpose<<<N, 1024>>>. */
export const KERNELS = {
  slow: { row: "blockIdx.x", col: "threadIdx.x * (N / blockDim.x) + j" },
  reads: { row: "blockIdx.x", col: "j * blockDim.x + threadIdx.x" },
  writes: { row: "j * blockDim.x + threadIdx.x", col: "blockIdx.x" },
  patch: { row: "blockIdx.x / 8 * 8 + threadIdx.x % 8", col: "(blockIdx.x % 8 * 8 + j) * 128 + threadIdx.x / 8" },
} satisfies Record<string, Source>;

export interface Kernel {
  row: Fn;
  col: Fn;
}

export const compile = (src: Source): Kernel => ({ row: parse(src.row), col: parse(src.col) });

const envOf = (block: number, thread: number, j: number): Env => ({ "threadIdx.x": thread, "blockIdx.x": block, "blockDim.x": THREADS, N, j });

/** The element (row, column) each lane of one warp moves. */
export function warp(k: Kernel, block: number, w: number, j: number): Array<[number, number]> {
  return Array.from({ length: LANES }, (_, lane) => {
    const env = envOf(block, w * LANES + lane, j);
    return [k.row(env), k.col(env)];
  });
}

/** The sectors that cover a set of floats, in address order, each with its eight cells marked used or not. */
export function sectors(words: number[]): boolean[][] {
  const found = new Map<number, boolean[]>();
  for (const word of words) {
    const s = Math.floor(word / PER_SECTOR);
    if (!found.has(s)) found.set(s, new Array<boolean>(PER_SECTOR).fill(false));
    found.get(s)![word - s * PER_SECTOR] = true;
  }
  return [...found].sort(([a], [b]) => a - b).map(([, cells]) => cells);
}

export const readSectors = (at: Array<[number, number]>): boolean[][] => sectors(at.map(([row, col]) => row * N + col));
export const writeSectors = (at: Array<[number, number]>): boolean[][] => sectors(at.map(([row, col]) => col * N + row));

/** Warp instructions for each of the two memory lines. */
export const INSTRUCTIONS = (N * N) / LANES;
export const FEWEST = 4;

export interface Result {
  /** The warp that is drawn: block 1, threads 0 to 31, first iteration. */
  read: boolean[][];
  write: boolean[][];
  /** Mean sectors per instruction, and whether every sampled warp needed the same. */
  reads: number;
  writes: number;
  exact: boolean;
  /** Sectors for the whole launch, reads and writes. */
  total: number;
  /** Empty if every element goes to its place. */
  fault: string;
}

/** A fixed spread of blocks: the first ones, powers of two and their neighbours, and some in between. */
export const BLOCKS: number[] = [
  ...new Set([...Array(18).keys(), ...Array.from({ length: 13 }, (_, i) => 2 ** i), ...Array.from({ length: 13 }, (_, i) => 2 ** i - 1), ...Array.from({ length: 12 }, (_, i) => (i * 2657 + 911) % N), N - 2, N - 1]),
].sort((a, b) => a - b);

let marks: Uint32Array | null = null;

/**
 * The launch runs N x N iterations, so it transposes exactly if no element
 * is outside the matrix and none is moved twice. This looks at every
 * element of the blocks above, and at four iterations of every block.
 */
export function fault(k: Kernel, blocks: number[] = BLOCKS): string {
  const env = envOf(0, 0, 0);
  // One bit per element, kept between calls.
  const seen = (marks ??= new Uint32Array((N * N) / 32));
  const visit = (block: number, thread: number, j: number): string => {
    env["blockIdx.x"] = block;
    env["threadIdx.x"] = thread;
    env.j = j;
    const row = k.row(env);
    const col = k.col(env);
    if (row < 0 || row >= N || col < 0 || col >= N) return `block ${block}, thread ${thread} reaches for row ${row}, column ${col}, outside the matrix`;
    const id = row * N + col;
    if ((seen[id >>> 5] >>> (id & 31)) & 1) return `row ${row}, column ${col} is moved twice, so some other element is never moved`;
    seen[id >>> 5] |= 1 << (id & 31);
    return "";
  };
  for (const [thread, j] of [[0, 0], [1, 1], [517, 3], [1023, 7]]) {
    seen.fill(0);
    for (let block = 0; block < N; block++) {
      const why = visit(block, thread, j);
      if (why) return why;
    }
  }
  seen.fill(0);
  for (const block of blocks)
    for (let j = 0; j < ITERATIONS; j++)
      for (let thread = 0; thread < THREADS; thread++) {
        const why = visit(block, thread, j);
        if (why) return why;
      }
  return "";
}

export function run(src: Source): Result {
  const k = compile(src);
  const at = warp(k, 1, 0, 0);
  let reads = 0;
  let writes = 0;
  let exact = true;
  let n = 0;
  const first = [readSectors(at).length, writeSectors(at).length];
  for (const block of BLOCKS)
    for (let i = 0; i < 6; i++) {
      const lanes = warp(k, block, (block * 7 + i * 11) % (THREADS / LANES), (block + i) % ITERATIONS);
      const r = readSectors(lanes).length;
      const w = writeSectors(lanes).length;
      exact &&= r === first[0] && w === first[1];
      reads += r;
      writes += w;
      n++;
    }
  reads /= n;
  writes /= n;
  return { read: readSectors(at), write: writeSectors(at), reads, writes, exact, total: Math.round((reads + writes) * INSTRUCTIONS), fault: fault(k) };
}
