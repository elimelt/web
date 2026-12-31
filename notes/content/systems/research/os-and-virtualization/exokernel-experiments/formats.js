// One program's metadata: eight block numbers,
// 0 where there is none, then the file's size.
export const pointers = (m) =>
  m.slice(0, 8).filter((b) => b > 0);

// Another's: the first block and the number of blocks.
export const run = ([first, count]) =>
  Array.from({ length: count }, (_, i) => first + i);
