// The three recorded programs, half a million references each, and the queue
// of twelve that every figure and number on the page uses.

import { Job, type Program } from "./model.ts";

const NAMES = ["sort", "gzip", "bzip2"];
const RECORDED = 500_000;
/** References in one run of a program: its recording four times over. */
export const LENGTH = 2_000_000;

/** refs.bin.gz, unpacked: the recordings one after another, a byte per reference. */
export function unpack(bytes: Uint8Array): Program[] {
  if (bytes.length !== NAMES.length * RECORDED) throw new Error(`expected ${NAMES.length * RECORDED} references, got ${bytes.length}`);
  return NAMES.map((name, i) => {
    const refs = bytes.subarray(i * RECORDED, (i + 1) * RECORDED);
    return { name, refs, pages: refs.reduce((a, p) => Math.max(a, p), 0) + 1 };
  });
}

/** Twelve programs, three kinds in turn. Copies of one program start at different places. */
export function queue(programs: Program[], { shift = 0, count = 12, runs = 1 } = {}): Job[] {
  return Array.from({ length: count }, (_, i) => new Job(programs[i % programs.length], i * 77_777 + shift, LENGTH, runs));
}
