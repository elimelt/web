// The disk check of Xok (Kaashoek et al., SOSP 1997, section 4.1), cut down:
// blocks have no types, and free is the kernel's own set of free blocks.
// owns comes from the program. It maps metadata to a list of block numbers.

// A new metadata block, still all zeros, has to own nothing.
export const create = (owns, m) => owns(m).length === 0;

// The program asks for a block and says how m should change:
// a list of [place, value]. The kernel makes the change itself.
export function allocate(owns, m, change, block, free) {
  const next = [...m];
  for (const [i, value] of change) next[i] = value;

  const before = new Set(owns(m));
  const after = new Set(owns(next));
  const wanted = before.add(block);
  const same = after.size === wanted.size
    && [...after].every((b) => wanted.has(b));

  if (!same || !free.has(block)) return null; // refused
  free.delete(block);
  return next;
}

// Checks a later request to read a block.
export const mayRead = (owns, m, block) =>
  owns(m).includes(block);
