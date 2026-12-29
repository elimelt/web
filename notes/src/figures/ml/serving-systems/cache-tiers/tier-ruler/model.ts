// Rates in GB/s at which servers were measured to make K,V, and at which
// tiers deliver it. Every number is somebody's measurement or a line rate;
// nothing is interpolated.

export interface Point { tokens: string; rate: number }
export interface Row { model: string; on: string; points: Point[] }
export interface Tier { id: string; name: string; rate: number }

/** Gb/s to GB/s for 1K, 8K, 32K and 128K tokens: PrfaaS (arXiv 2604.15039), Table 3. */
const prfaas = (...gbits: number[]): Point[] => ["1K", "8K", "32K", "128K"].map((tokens, i) => ({ tokens, rate: gbits[i] / 8 }));

/** Qwen3-8B: 36 layers, K and V, 8 heads of 128 numbers, 2 bytes. */
export const QWEN3_8B = 36 * 2 * 8 * 128 * 2;
/** Mooncake's table for vLLM: time to first token less the transfer inside it, in ms. */
const mooncake = (tokens: number, ttft: number, transfer: number): Point => ({ tokens: `${tokens / 1024}K`, rate: (tokens * QWEN3_8B) / (ttft - transfer) / 1e6 });

export const ROWS: Row[] = [
  // py-kvcache (arXiv 2609.11744), Figure 7: the rate a tier needs to break even, loading's fixed costs included.
  { model: "Llama 3.2 3B", on: "one H100, rate needed to break even", points: [{ tokens: "1K", rate: 23.2 }, { tokens: "8K", rate: 10.4 }, { tokens: "80K", rate: 3.5 }] },
  { model: "MiniMax-M2.5", on: "eight H200", points: prfaas(4.94, 32.87, 59.93, 47.82) },
  { model: "Qwen3-8B", on: "eight H800", points: [mooncake(1024, 67.29, 1.5), mooncake(8192, 212.05, 8.84), mooncake(32768, 749.62, 31.65)] },
  { model: "Qwen3-235B", on: "eight H200", points: prfaas(4.12, 22.42, 33.35, 21.5) },
  { model: "Qwen3.5-397B, hybrid", on: "eight H200", points: prfaas(4.13, 6.28, 8.25, 7.47) },
  { model: "MiMo-V2-Flash, hybrid", on: "eight H200", points: prfaas(0.82, 2.85, 4.66, 4.71) },
  { model: "Kimi Linear, hybrid", on: "eight H200", points: prfaas(1.19, 2.29, 3.87, 4.88) },
  { model: "Ring-2.5-1T, hybrid", on: "eight H200", points: prfaas(7.27, 4.47, 2.59, 1.46) },
];

export const TIERS: Tier[] = [
  { id: "net10", name: "10 Gb/s network", rate: 1.25 },
  { id: "ssd4", name: "SSD, PCIe 4", rate: 6 },
  { id: "net100", name: "100 Gb/s network", rate: 12.5 },
  { id: "ssd5", name: "SSD, PCIe 5", rate: 13.5 },
  { id: "host4", name: "host memory, PCIe 4", rate: 25 },
  { id: "host5", name: "host memory, PCIe 5", rate: 55 },
];

export const LOW = 0.08;
export const HIGH = 80;
/** Place of a rate on the logarithmic scale, 0 to 1. */
export const place = (rate: number): number => Math.log(rate / LOW) / Math.log(HIGH / LOW);
export const rateAt = (x: number): number => LOW * (HIGH / LOW) ** x;
/** A tier helps when it delivers faster than the GPUs compute. */
export const loadWins = (tier: number, gpu: number): boolean => tier > gpu;
export const show = (rate: number): string => (rate >= 10 ? rate.toFixed(rate % 1 ? 1 : 0) : rate >= 1 ? String(Number(rate.toFixed(2))) : rate.toFixed(2));
export const tierAt = (rate: number): Tier | undefined => TIERS.find((t) => Math.abs(t.rate / rate - 1) < 0.004);

export function wins(tier: number): [number, number] {
  const all = ROWS.flatMap((r) => r.points);
  return [all.filter((p) => loadWins(tier, p.rate)).length, all.length];
}
