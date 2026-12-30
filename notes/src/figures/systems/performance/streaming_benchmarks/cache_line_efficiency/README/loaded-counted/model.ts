// What each loop of benchmark.c loads from the buffer per step of 64 bytes, and
// what it adds to the byte count. The test reads both from the code itself.

export const STEP = 64;
export const SPAN = 128;

export interface Row {
  name: string;
  as: string;
  loads: number;
  counts: number;
}

export const rows: Row[] = [
  { name: "seq8", as: "", loads: 8, counts: 8 },
  { name: "seq64", as: "as written", loads: 64, counts: 64 },
  { name: "seq64", as: "as compiled", loads: 1, counts: 64 },
];

/** Is this byte of the buffer loaded? Every step starts at a multiple of 64. */
export const loaded = (row: Row, byte: number): boolean => byte % STEP < row.loads;
