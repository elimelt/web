// Which lines of the two programs say the same thing, as line numbers in
// add.py and addition.cu. pairs.test.ts checks that they still do.
export const FILES = { triton: "triton-experiments/add.py", cuda: "triton-experiments/addition.cu" };

export const PAIRS: { triton: [number, number]; cuda: [number, number] }[] = [
  { triton: [6, 7], cuda: [7, 9] },
  { triton: [8, 9], cuda: [10, 10] },
  { triton: [10, 10], cuda: [11, 11] },
  { triton: [11, 13], cuda: [12, 12] },
  { triton: [19, 20], cuda: [41, 43] },
];
