// Rates in GB/s at which servers were measured to make K,V, and at which
// tiers deliver it. Every number is somebody's measurement or a line rate;
// nothing is interpolated.

export interface Point { tokens: string; rate: number }
export interface Row { model: string; points: Point[] }
export interface Tier { id: string; name: string; rate: number }

/** Gb/s to GB/s for 1K, 8K, 32K and 128K tokens: PrfaaS (arXiv 2604.15039), Table 3. */
const prfaas = (...gbits: number[]): Point[] => ["1K", "8K", "32K", "128K"].map((tokens, i) => ({ tokens, rate: gbits[i] / 8 }));

/** Qwen3-8B: 36 layers, K and V, 8 heads of 128 numbers, 2 bytes. */
export const QWEN3_8B = 36 * 2 * 8 * 128 * 2;
/** Mooncake's table for vLLM: time to first token less the transfer inside it, in ms. */
const mooncake = (tokens: number, ttft: number, transfer: number): Point => ({ tokens: `${tokens / 1024}K`, rate: (tokens * QWEN3_8B) / (ttft - transfer) / 1e6 });

/** Hybrids, where few layers keep K,V for the whole prompt, and models where every layer does. */
export const GROUPS: { name: string; rows: Row[] }[] = [
  {
    name: "Hybrid",
    rows: [
      { model: "Qwen3.5-397B", points: prfaas(4.13, 6.28, 8.25, 7.47) },
      { model: "MiMo-V2-Flash", points: prfaas(0.82, 2.85, 4.66, 4.71) },
      { model: "Kimi Linear", points: prfaas(1.19, 2.29, 3.87, 4.88) },
      { model: "Ring-2.5-1T", points: prfaas(7.27, 4.47, 2.59, 1.46) },
    ],
  },
  {
    name: "Every layer keeps K,V",
    rows: [
      { model: "MiniMax-M2.5", points: prfaas(4.94, 32.87, 59.93, 47.82) },
      { model: "Qwen3-8B", points: [mooncake(1024, 67.29, 1.5), mooncake(8192, 212.05, 8.84), mooncake(32768, 749.62, 31.65)] },
      { model: "Qwen3-235B", points: prfaas(4.12, 22.42, 33.35, 21.5) },
    ],
  },
];
export const ROWS: Row[] = GROUPS.flatMap((g) => g.rows);

export const TIERS: Tier[] = [
  { id: "net10", name: "10 Gb/s network", rate: 1.25 },
  { id: "ssd4", name: "SSD, PCIe 4", rate: 6 },
  { id: "net100", name: "100 Gb/s network", rate: 12.5 },
  { id: "ssd5", name: "SSD, PCIe 5", rate: 13.5 },
  { id: "host5", name: "host memory, PCIe 5", rate: 55 },
];

export const LOW = 0.08;
export const HIGH = 80;
/** Place of a rate on the logarithmic scale, 0 to 1. */
export const place = (rate: number): number => Math.log(rate / LOW) / Math.log(HIGH / LOW);
/** A tier can help only when it delivers faster than the GPUs compute; loading's fixed costs are not in it. */
export const loadWins = (tier: number, gpu: number): boolean => tier > gpu;

export function wins(tier: number): [number, number] {
  const all = ROWS.flatMap((r) => r.points);
  return [all.filter((p) => loadWins(tier, p.rate)).length, all.length];
}
