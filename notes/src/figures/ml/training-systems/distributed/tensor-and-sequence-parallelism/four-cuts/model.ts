// Y = GeLU(X A), Z = Y B on two GPUs, with A and B each cut by columns or by
// rows. Every tile is computed from what that GPU holds, and a message is
// inserted wherever the next operation needs another state than the last one
// left. Free of the DOM: tests, render.ts and client.ts all run it.

export type Matrix = number[][];
/** What a GPU holds of a matrix: all of it, its half, or one term of a sum. */
export type Held = "copy" | "slice" | "sum";
export type Cut = "columns" | "rows";
export type Pass = "forward" | "backward";
export type Op = "AllReduce" | "ReduceScatter" | "AllGather";

export const TOKENS = 4;
export const WIDTH = 4;
/** An MLP is usually four times as wide inside. */
export const INNER = 16;
export const GPUS = 2;

export interface Tile {
  name: string;
  held: Held;
  /** One matrix per GPU. A slice is only its own half of the columns. */
  parts: Matrix[];
  cols: number;
}
export interface Message {
  op: Op | null;
  /** In units of one AllGather of a TOKENS x WIDTH matrix. */
  units: number;
}
export interface Run {
  /** From the top: X, X for A, X A, Y, Y B, Z (or the gradients of these). */
  tiles: Tile[];
  /** Between tiles 0 and 1, 2 and 3, 4 and 5. */
  messages: Message[];
  units: number;
  sends: number;
}

export const matmul = (a: Matrix, b: Matrix): Matrix => a.map((r) => b[0].map((_, j) => r.reduce((s, v, k) => s + v * b[k][j], 0)));
export const transpose = (a: Matrix): Matrix => a[0].map((_, j) => a.map((r) => r[j]));
export const times = (a: Matrix, b: Matrix): Matrix => a.map((r, i) => r.map((v, j) => v * b[i][j]));
const add = (a: Matrix, b: Matrix): Matrix => a.map((r, i) => r.map((v, j) => v + b[i][j]));
const half = (i: number, n: number): [number, number] => [(i * n) / GPUS, ((i + 1) * n) / GPUS];
const columns = (a: Matrix, i: number): Matrix => a.map((r) => r.slice(...half(i, r.length)));
const rows = (a: Matrix, i: number): Matrix => a.slice(...half(i, a.length));
const beside = (parts: Matrix[]): Matrix => parts[0].map((_, r) => parts.flatMap((p) => p[r]));
const gpus = <T>(f: (i: number) => T): T[] => Array.from({ length: GPUS }, (_, i) => f(i));

const K = Math.sqrt(2 / Math.PI);
export const gelu = (x: number): number => 0.5 * x * (1 + Math.tanh(K * (x + 0.044715 * x ** 3)));
export const slope = (x: number): number => {
  const th = Math.tanh(K * (x + 0.044715 * x ** 3));
  return 0.5 * (1 + th) + 0.5 * x * (1 - th * th) * K * (1 + 3 * 0.044715 * x * x);
};
export const map = (a: Matrix, f: (x: number) => number): Matrix => a.map((r) => r.map(f));

/** Numbers from a fixed seed (mulberry32), one decimal each. */
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export interface Inputs { X: Matrix; A: Matrix; B: Matrix; dZ: Matrix }
export function inputs(seed = 7): Inputs {
  const r = random(seed);
  const m = (n: number, k: number): Matrix => Array.from({ length: n }, () => Array.from({ length: k }, () => Math.round((r() * 2 - 1) * 10) / 10));
  return { X: m(TOKENS, WIDTH), A: m(WIDTH, INNER), B: m(INNER, WIDTH), dZ: m(TOKENS, WIDTH) };
}

/** The matrix that a tile stands for. */
export const whole = (t: Pick<Tile, "held" | "parts">): Matrix => (t.held === "copy" ? t.parts[0] : t.held === "slice" ? beside(t.parts) : t.parts.reduce(add));

/** Puts a tile into the state the next operation needs, by the cheapest message. */
export function convert(t: Tile, to: Held, name: string): { tile: Tile; message: Message } {
  const done = (op: Op | null, each: number, parts: Matrix[]) => ({ tile: { name, held: to, parts, cols: t.cols }, message: { op, units: (each * t.cols) / WIDTH } });
  if (t.held === to) return done(null, 0, t.parts);
  if (to === "sum") throw new Error("nothing needs a sum");
  const all = whole(t);
  if (to === "copy") return done(t.held === "sum" ? "AllReduce" : "AllGather", t.held === "sum" ? 2 : 1, gpus(() => all));
  return done(t.held === "sum" ? "ReduceScatter" : null, t.held === "sum" ? 1 : 0, gpus((i) => columns(all, i)));
}

/** By columns a matrix needs its whole input and leaves a slice; by rows it needs a slice and leaves a sum. */
export const needs = (c: Cut): Held => (c === "columns" ? "copy" : "slice");
export const leaves = (c: Cut): Held => (c === "columns" ? "slice" : "sum");
/** What a GPU gets of the gradient of an input that it held as `h` and used in its own work. */
const back = (c: Cut): Held => (c === "columns" ? "sum" : "slice");

const piece = (m: Matrix, c: Cut, i: number): Matrix => (c === "columns" ? columns(m, i) : rows(m, i));

export function run(a: Cut, b: Cut, pass: Pass, x: Inputs = inputs()): Run {
  const A = gpus((i) => piece(x.A, a, i));
  const B = gpus((i) => piece(x.B, b, i));

  const x0: Tile = { name: "X", held: "copy", parts: gpus(() => x.X), cols: WIDTH };
  const x1 = convert(x0, needs(a), "X for A");
  const u: Tile = { name: "XA", held: leaves(a), parts: gpus((i) => matmul(x1.tile.parts[i], A[i])), cols: INNER };
  const u1 = convert(u, needs(b), "XA");
  const y: Tile = { ...u1.tile, name: "Y = GeLU(XA)", parts: u1.tile.parts.map((p) => map(p, gelu)) };
  const p: Tile = { name: "YB", held: leaves(b), parts: gpus((i) => matmul(y.parts[i], B[i])), cols: WIDTH };
  const z = convert(p, "copy", "Z");
  const finish = (tiles: Tile[], messages: Message[]): Run => ({ tiles, messages, units: messages.reduce((s, m) => s + m.units, 0), sends: messages.filter((m) => m.op).length });
  if (pass === "forward") return finish([x0, x1.tile, u, y, p, z.tile], [x1.message, u1.message, z.message]);

  // Backwards. The gradient of what a cut left must come in as that GPU can use it:
  // its own columns of it, or, for a term of a sum, all of it.
  const into = (c: Cut): Held => (c === "columns" ? "slice" : "copy");
  const dz: Tile = { name: "Z", held: "copy", parts: gpus(() => x.dZ), cols: WIDTH };
  const dp = convert(dz, into(b), "YB");
  const dy = gpus((i) => matmul(dp.tile.parts[i], transpose(B[i])));
  const dyT: Tile = { name: "Y", held: back(b), parts: dy, cols: INNER };
  // The slope comes before the message: a GPU knows XA only in the state its GeLU had.
  const du: Tile = { ...dyT, parts: dy.map((g, i) => times(g, map(u1.tile.parts[i], slope))) };
  const du1 = convert(du, into(a), "XA");
  const dx: Tile = { name: "X", held: back(a), parts: gpus((i) => matmul(du1.tile.parts[i], transpose(A[i]))), cols: WIDTH };
  const dx0 = convert(dx, "copy", "X");
  return finish([dx0.tile, dx, du1.tile, dyT, dp.tile, dz], [dx0.message, du1.message, dp.message]);
}

/** The same computation on one device. */
export function unsplit(x: Inputs) {
  const U = matmul(x.X, x.A);
  const Y = map(U, gelu);
  const dU = times(matmul(x.dZ, transpose(x.B)), map(U, slope));
  return { U, Y, Z: matmul(Y, x.B), dY: matmul(x.dZ, transpose(x.B)), dU, dX: matmul(dU, transpose(x.A)) };
}

export const CUTS: [Cut, Cut][] = [["columns", "columns"], ["columns", "rows"], ["rows", "columns"], ["rows", "rows"]];
