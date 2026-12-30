// Voltages while a cell is read, as fractions of the supply. A sketch: the
// wire is given six times the cell's capacitance, and time has no unit.
export const RATIO = 6;
export const OPEN = 18;
export const AMP = 48;
export const END = 100;

/** Where cell and wire meet when their charge is shared. */
export const shared = (cell: number, wire: number, ratio = RATIO): number => (cell + ratio * wire) / (1 + ratio);

/** A DRAM cell that holds a 1, and its bit line. */
export function dram(t: number): { cell: number; line: number } {
  if (t <= OPEN) return { cell: 1, line: 0.5 };
  const meet = shared(1, 0.5);
  const far = Math.exp(-(Math.min(t, AMP) - OPEN) / 4);
  const at = { cell: meet + (1 - meet) * far, line: meet + (0.5 - meet) * far };
  if (t <= AMP) return at;
  // The line is driven first, and the cell fills up behind it.
  const left = (slow: number) => Math.exp(-(t - AMP) / slow);
  return { cell: 1 - (1 - at.cell) * left(15), line: 1 - (1 - at.line) * left(6) };
}

/** The bit line on the side where an SRAM cell holds a 0. */
export const sram = (t: number): number => (t <= OPEN ? 1 : Math.exp(-(t - OPEN) / 22));
