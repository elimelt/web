// The operand collector of banked_regfile.sv (Model 2 in the GPU note), cycle
// by cycle. A register's bank is reg % banks. Each cycle the collector grants
// pending sources in operand order, at most `ports` distinct registers per
// bank; a source naming a register already granted this cycle shares that
// read. An instruction is accepted in the cycle its predecessor's last read
// happens (in_ready = !a_valid || done), so reads of consecutive instructions
// run back to back.

export interface Config {
  banks: number;
  ports: number;
}

export const CONFIGS: (Config & { label: string })[] = [
  { banks: 1, ports: 1, label: "1 × 1" },
  { banks: 2, ports: 1, label: "2 × 1" },
  { banks: 2, ports: 2, label: "2 × 2 (Volta-like)" },
  { banks: 4, ports: 1, label: "4 × 1 (Maxwell-like)" },
];

export const MAX_REG = 15;

export interface Instr {
  op: string;
  dst: number;
  src: [number, number, number];
}

export const bankOf = (reg: number, cfg: Config) => reg % cfg.banks;

/** select_reads from the RTL: which pending sources are read this cycle. */
export function selectReads(src: number[], pend: boolean[], cfg: Config): boolean[] {
  const used = new Array(cfg.banks).fill(0);
  const g = [false, false, false];
  for (let j = 0; j < 3; j++) {
    if (!pend[j]) continue;
    let dup = false;
    for (let k = 0; k < j; k++) if (g[k] && src[k] === src[j]) dup = true;
    if (dup) g[j] = true;
    else if (used[bankOf(src[j], cfg)] < cfg.ports) {
      g[j] = true;
      used[bankOf(src[j], cfg)]++;
    }
  }
  return g;
}

export interface Read {
  instr: number;
  operand: number; // 0, 1, 2 for a, b, c
  reg: number;
  bank: number;
  shared: boolean; // rides on another operand's read of the same register
}

/** The cycles one instruction spends reading: the sources granted in each. */
export function collect(src: number[], cfg: Config, instr = 0): Read[][] {
  let pend = [true, true, true];
  const cycles: Read[][] = [];
  while (pend.some(Boolean)) {
    const g = selectReads(src, pend, cfg);
    const reads: Read[] = [];
    for (let j = 0; j < 3; j++) {
      if (!g[j]) continue;
      const shared = reads.some((r) => r.reg === src[j]);
      reads.push({ instr, operand: j, reg: src[j], bank: bankOf(src[j], cfg), shared });
    }
    cycles.push(reads);
    pend = pend.map((p, j) => p && !g[j]);
    if (cycles.length > 3) throw new Error("collector did not finish");
  }
  return cycles;
}

export interface Schedule {
  cycles: Read[][]; // every read cycle of the stream, in order
  start: number[]; // first read cycle of each instruction
  length: number[]; // read cycles of each instruction
  stalls: number; // cycles in which in_ready is low
}

export function schedule(stream: Instr[], cfg: Config): Schedule {
  const cycles: Read[][] = [];
  const start: number[] = [];
  const length: number[] = [];
  stream.forEach((ins, i) => {
    const c = collect(ins.src, cfg, i);
    start.push(cycles.length);
    length.push(c.length);
    cycles.push(...c);
  });
  return { cycles, start, length, stalls: length.reduce((a, n) => a + n - 1, 0) };
}

/** The closed form the testbench checks: max over banks of ceil(distinct registers in the bank / ports). */
export function closedForm(src: number[], cfg: Config): number {
  const per = new Array(cfg.banks).fill(0);
  for (const r of new Set(src)) per[bankOf(r, cfg)]++;
  return Math.max(1, ...per.map((d) => Math.ceil(d / cfg.ports)));
}

export const DEFAULT_STREAM: Instr[] = [
  { op: "FFMA", dst: 0, src: [1, 3, 5] },
  { op: "FFMA", dst: 2, src: [1, 2, 3] },
  { op: "FFMA", dst: 4, src: [4, 4, 6] },
  { op: "FFMA", dst: 7, src: [5, 7, 0] },
];
