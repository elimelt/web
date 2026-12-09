// PLACEHOLDER, overwritten by make_figure_data.py
export interface Series { median: number[]; min: number[]; max: number[] }
export interface MeasuredGroup { n: number; sizes: number[]; ring: Series; tree: Series; runs: number; fit: { alpha_ring_us: number; alpha_tree_us: number; B_MBps: number }; measuredCrossover: number | null; predictedCrossover: number | null }
const g = (n: number): MeasuredGroup => ({ n, sizes: [256, 4194304], ring: { median: [1e-3, 0.08], min: [1e-3, 0.08], max: [1e-3, 0.08] }, tree: { median: [1e-3, 0.08], min: [1e-3, 0.08], max: [1e-3, 0.08] }, runs: 15, fit: { alpha_ring_us: 100, alpha_tree_us: 40, B_MBps: 100 }, measuredCrossover: 3e4, predictedCrossover: 3e4 });
export const MEASURED: MeasuredGroup[] = [g(2), g(4), g(8)];
