// A page walk over the recorded tables. No DOM.

import { LARGE, MAPPINGS, NO_EXEC, PRESENT, TABLES, TOP, WRITE, frameOf, type Mapping } from "../process.ts";

export interface Step {
  level: number;
  slot: number;
  /** The slots of this table that hold something. */
  used: number[];
  /** What the slot holds; null in the kernel's half, which wasn't recorded. */
  entry: bigint | null;
}

export interface Walk {
  va: bigint;
  steps: Step[];
  end: "page" | "empty" | "refused" | "kernel" | "malformed";
  mapping?: Mapping;
  /** Bytes in the page, when one was found. */
  size: number;
  frame: number;
  physical: bigint;
  write: boolean;
  exec: boolean;
}

export const shift = (level: number): bigint => BigInt(12 + 9 * (level - 1));
export const slotOf = (va: bigint, level: number): number => Number((va >> shift(level)) & 511n);
/** Where malloc's code was in the recorded process. */
export const MALLOC = 0x7f6a742ad440n;

export const mappingOf = (va: bigint): Mapping | undefined => MAPPINGS.find((m) => m.start <= va && va < m.end);

export function walk(va: bigint): Walk {
  const out: Walk = { va, steps: [], end: "empty", mapping: mappingOf(va), size: 0, frame: 0, physical: 0n, write: true, exec: true };
  const high = va >> 47n;
  if (high !== 0n && high !== 0x1ffffn) return { ...out, end: "malformed" };
  let frame = TOP;
  for (let level = 4; level >= 1; level--) {
    const table = TABLES.get(frame)!;
    const slot = slotOf(va, level);
    const used = [...table.entries.keys()];
    if (high) {
      out.steps.push({ level, slot, used, entry: null });
      return { ...out, end: "kernel" };
    }
    const entry = table.entries.get(slot) ?? 0n;
    out.steps.push({ level, slot, used, entry });
    if (!(entry & PRESENT)) return { ...out, end: entry ? "refused" : "empty" };
    out.write &&= !!(entry & WRITE);
    out.exec &&= !(entry & NO_EXEC);
    if (level === 1 || (level < 4 && entry & LARGE)) {
      const size = 1 << Number(shift(level));
      // Bit 12 of a large entry is a flag, so take only the bits a page this big can have.
      const start = (BigInt(frameOf(entry)) << 12n) & ~BigInt(size - 1);
      return { ...out, end: "page", size, frame: Number(start >> 12n), physical: start + (va & BigInt(size - 1)) };
    }
    frame = frameOf(entry);
  }
  throw new Error("a walk ends at level 1");
}

/** Reads what someone typed: hex, or octal in groups or with 0o in front. */
export function parse(text: string): bigint | string {
  const t = text.trim().toLowerCase().replace(/[`'_]/g, "");
  const solid = t.replace(/\s+/g, "");
  if (!solid) return "Type an address, like 0x7fff48e30000.";
  let va: bigint;
  if (/^0x[0-9a-f]+$/.test(solid)) va = BigInt(solid);
  else if (/^(0o)?[0-7]+$/.test(solid) && (solid.startsWith("0o") || /\s/.test(t) || solid.length === 16)) va = BigInt(`0o${solid.replace(/^0o/, "")}`);
  else if (/^[0-9a-f]+$/.test(solid)) va = BigInt(`0x${solid}`);
  else return "That isn't a hexadecimal or octal number.";
  return va >> 64n ? "That is more than 64 bits." : va;
}

export const hex = (n: bigint): string => `0x${n.toString(16)}`;

/** The address in octal, cut where the walk cuts it. */
export function groups(va: bigint): string[] {
  const o = (va & 0xffffffffffffn).toString(8).padStart(16, "0");
  return [o.slice(0, 3), o.slice(3, 6), o.slice(6, 9), o.slice(9, 12), o.slice(12)];
}

/** The same address with another slot chosen at one level; level 0 is the byte in the page. */
export function withSlot(va: bigint, level: number, slot: number): bigint {
  const at = level ? shift(level) : 0n;
  const mask = (level ? 511n : 4095n) << at;
  const to = (va & ~mask) | (BigInt(slot) << at);
  // Bits 48 to 63 follow bit 47, so a slot in the upper half gives a kernel address.
  return level === 4 ? BigInt.asUintN(64, BigInt.asIntN(48, to)) : to;
}

/** The next slot in use after (or before) this one, or the slot itself. */
export function nextUsed(used: number[], slot: number, direction: 1 | -1): number {
  const beyond = used.filter((u) => (u - slot) * direction > 0);
  return beyond.length ? (direction > 0 ? Math.min(...beyond) : Math.max(...beyond)) : slot;
}

/** A user address drawn evenly from all 2^47 of them. */
export const randomAddress = (random: () => number): bigint => (BigInt(Math.floor(random() * 2 ** 24)) << 23n) | BigInt(Math.floor(random() * 2 ** 23));
