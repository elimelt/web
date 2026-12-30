// The issue path of gpu-architecture-rtl/rtl/toy_partition.sv, cycle by cycle:
// round-robin arbiter, one-entry issue latch, two register banks with two read
// ports each, an operand register and four execute stages. Every warp runs the
// chain IMAD R3, R1, R<b>, R3. The test holds it to traces of the Verilog.

export const STAGES = 4;
const SLOTS = 16;
export const WARPS = [1, 2, 4, 8, 16];

export interface Read { warp: number; reg: number }
export interface Cycle {
  issue: number | null;
  latch: number | null;
  /** bank 0 ports a and b, then bank 1 ports a and b */
  ports: (Read | null)[];
  operands: number | null;
  exec: (number | null)[];
}

/** Which of the pending sources two banks with two ports each can read at once. */
function reads(src: number[], pending: number[]): number[] {
  const seen = new Set<number>();
  const used = [0, 0];
  return pending.filter((j) => {
    if (seen.has(src[j])) return true;
    if (used[src[j] % 2] === 2) return false;
    used[src[j] % 2]++;
    seen.add(src[j]);
    return true;
  });
}

/** Cycles an instruction occupies the read ports. */
export const held = (b: number): number => (b % 2 === 1 && b !== 1 && b !== 3 ? 2 : 1);

export function simulate(b: number, warps: number, cycles: number): Cycle[] {
  const src = [1, b, 3];
  const busy = Array<boolean>(warps).fill(false); // R3 has a write in flight
  let next = 0;
  let latch: number | null = null;
  let reading: { warp: number; pending: number[] } | null = null;
  let operands: number | null = null;
  let exec = Array<number | null>(STAGES).fill(null);
  const out: Cycle[] = [];

  for (let t = 0; t < cycles; t++) {
    const now = reading ? reads(src, reading.pending) : [];
    const left: number[] = reading ? reading.pending.filter((j) => !now.includes(j)) : [];
    const portsFree = left.length === 0;
    const latchFree = latch === null || portsFree;

    // The search starts after the warp served last and wraps around all 16 slots.
    let issue: number | null = null;
    for (let i = 0; latchFree && issue === null && i < SLOTS; i++) {
      const w = (next + i) % SLOTS;
      if (w < warps && !busy[w]) issue = w;
    }

    const regs = [...new Set(now.map((j) => src[j]))];
    const ports = [0, 1].flatMap((bank) => {
      const mine = regs.filter((r) => r % 2 === bank);
      return [0, 1].map((p) => (p < mine.length ? { warp: reading!.warp, reg: mine[p] } : null));
    });
    out.push({ issue, latch, ports, operands, exec });

    // The clock edge.
    const written = exec[STAGES - 1];
    exec = [operands, ...exec.slice(0, -1)];
    operands = reading && portsFree ? reading.warp : null;
    if (portsFree) {
      reading = latch === null ? null : { warp: latch, pending: [0, 1, 2] };
      latch = issue;
    } else {
      reading = { warp: reading!.warp, pending: left };
      if (latchFree) latch = issue;
    }
    if (written !== null) busy[written] = false;
    if (issue !== null) {
      busy[issue] = true;
      next = (issue + 1) % SLOTS;
    }
  }
  return out;
}

/** Cycles from an instruction's issue to that of the next one in its chain. */
export const latency = (b: number): number => STAGES + 3 + held(b);

/** Cycles between two issues in the long run: rate = min(W / L, 1 / held). */
export const spacing = (b: number, warps: number): number => Math.max(latency(b) / warps, held(b));
