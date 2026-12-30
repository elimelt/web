// Reads a second and mean time per read with a fixed number always waiting.
// The disk rows are simulated (io-experiments/disk_orders.json), the virtual
// disk's are medians of three fio runs (io-experiments/summary.json).
export const DEPTHS = [1, 2, 4, 8, 16, 32, 64, 128, 256];

export interface Point { rate: number; ms: number }
export interface Series { name: string; cls: string; points: Point[] }

export const SERIES: Series[] = [
  {
    name: 'virtual disk',
    cls: 'virtual',
    points: [
      { rate: 28465, ms: 0.0347 },
      { rate: 53067, ms: 0.0373 },
      { rate: 83162, ms: 0.0477 },
      { rate: 113348, ms: 0.0702 },
      { rate: 141935, ms: 0.1124 },
      { rate: 185215, ms: 0.1725 },
      { rate: 205566, ms: 0.311 },
      { rate: 239519, ms: 0.5341 },
      { rate: 258539, ms: 0.9898 },
    ],
  },
  {
    name: 'spinning disk, first to come round',
    cls: 'soon',
    points: [75.7, 90.5, 107.3, 126.9, 151.1, 180.5, 216.4, 255.8, 296.8].map((rate, i) => ({ rate, ms: [13.2, 22.1, 37.3, 63, 105.9, 177.4, 295.9, 500.3, 864.3][i] })),
  },
  {
    name: 'spinning disk, order of arrival',
    cls: 'arrival',
    points: [75.7, 75.7, 75.7, 75.7, 75.7, 75.8, 75.8, 75.8, 75.8].map((rate, i) => ({ rate, ms: [13.2, 26.4, 52.8, 105.6, 211.3, 422.3, 844.7, 1689.5, 3379.4][i] })),
  },
];

/** Times as many reads, and times as long each, against one at a time. */
export const gain = (s: Series, i: number): Point => ({ rate: s.points[i].rate / s.points[0].rate, ms: s.points[i].ms / s.points[0].ms });

// The plane: 10 µs to 10 s across, 10 to 1,000,000 reads a second upwards, both by powers of ten.
export const X = [0.01, 10000];
export const Y = [10, 1e6];
const share = (v: number, [lo, hi]: number[]): number => (100 * Math.log10(v / lo)) / Math.log10(hi / lo);
export const px = (ms: number): number => share(ms, X);
export const py = (rate: number): number => 100 - share(rate, Y);
