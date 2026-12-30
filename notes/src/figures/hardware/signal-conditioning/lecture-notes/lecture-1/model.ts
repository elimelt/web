// The cell and the two loads that both drawings of this note share.
// Cell: Panasonic NCR18650B datasheet.

export const CELL = { mm: [18.5, 65.3], wh: 3.6 * 3.35, whPerGram: 0.243, whPerCm3: 0.676 } as const;
export const YEAR = 365.25 * 24;

export interface Need { wh: number; grams: number; cm3: number; cells: number }
export function need(watts: number, hours = YEAR): Need {
  const wh = watts * hours;
  return { wh, grams: wh / CELL.whPerGram, cm3: wh / CELL.whPerCm3, cells: wh / CELL.wh };
}

/** Seconds out of every hundred that each part is on, and what it draws then. */
export const PERIOD = 100;
export const SENSOR = { watts: 0.5e-3, seconds: 100 };
export const RADIO = { watts: 15e-3, seconds: 1 };
export type Load = typeof SENSOR;
export const joules = (l: Load): number => l.watts * l.seconds;
export const average = (l: Load): number => joules(l) / PERIOD;

/** Units of drawing per millimetre: the same in both, so that cells compare. */
export const MM = 2;
