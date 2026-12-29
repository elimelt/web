// Resident warps of one H100 SM: the documented limits of compute capability
// 9.0 with the allocation rules of NVIDIA's occupancy calculator. A warp gets
// registers in units of 256 (8 per thread) from one of four quarters of the
// file; a block gets shared memory in units of 128 bytes, plus 1 KB reserved.

export const WARP = 32;
export const SLOTS = 64;
export const QUARTERS = 4;
/** Registers per lane in one quarter: 16,384 / 32. */
export const DEPTH = 512;
export const UNIT = 8;
export const MOST = 255;
const BLOCKS = 32;
const KB = 1024;
const up = (x: number, unit: number) => Math.ceil(x / unit) * unit;

export interface Launch { threads: number; regs: number; smemKB: number }

export function occupancy({ threads, regs, smemKB }: Launch) {
  const perBlock = Math.ceil(threads / WARP);
  const given = up(regs, UNIT);
  const bySlots = Math.floor(SLOTS / perBlock);
  const byRegs = given * up(perBlock, QUARTERS) > DEPTH * QUARTERS ? 0 : Math.floor((Math.floor(DEPTH / given) * QUARTERS) / perBlock);
  const byShared = smemKB > 227 ? 0 : Math.floor((228 * KB) / up(smemKB * KB + KB, 128));
  const blocks = Math.min(bySlots, byRegs, byShared, BLOCKS);
  return { blocks, warps: blocks * perBlock, bySlots, byRegs, byShared, given };
}

/** The figure: blocks of 128 threads, so each block puts one warp in each quarter. */
export const fit = (regs: number) => occupancy({ threads: 128, regs, smemKB: 0 });
