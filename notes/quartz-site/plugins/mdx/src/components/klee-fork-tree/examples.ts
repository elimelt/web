// Starting programs for the fork tree. The reader edits them freely.

export const EXAMPLES: Record<string, { label: string; src: string }> = {
  paper: {
    label: "The paper's example",
    src: `int f(int x) {
  if (x > 10) {
    if (x == 42) abort();
    return 1;
  }
  return 0;
}`,
  },
  two: {
    label: "Two inputs",
    src: `int f(int x, int y) {
  if (x == 42) {
    if (y == 7) abort();
    return 1;
  }
  return x + y;
}`,
  },
  div: {
    label: "Division",
    src: `int f(int x, int y) {
  int d = y - 2 * x;
  if (x < 0) return 0;
  return 100 / d;
}`,
  },
  loop: {
    label: "A loop",
    src: `int f(int x) {
  int i = 0;
  int n = 0;
  while (i < 3) {
    if (x % 2 == 1) n = n + 1;
    x = x / 2;
    i = i + 1;
  }
  assert(n != 3);
  return n;
}`,
  },
};

export const DEFAULT_EXAMPLE = "paper";
