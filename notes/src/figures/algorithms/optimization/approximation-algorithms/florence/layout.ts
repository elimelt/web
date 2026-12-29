// Where the families stand, once for a wide column and once for a phone.
// Units are CSS pixels at full size; layout.test.ts keeps names, lines and
// numbers clear of one another.

import { MARRIAGES, type Group } from "./model.ts";

export type Point = readonly [number, number];
export interface Layout {
  name: string;
  width: number;
  height: number;
  /** Size of the names, and of the box around one. */
  font: number;
  letter: number;
  pad: number;
  tall: number;
  at: Record<string, Point>;
}

export const WIDE: Layout = {
  name: "wide",
  width: 656,
  height: 384,
  font: 14,
  letter: 7.5,
  pad: 20,
  tall: 28,
  at: {
    Castellani: [160, 62],
    Peruzzi: [48, 180],
    Strozzi: [222, 180],
    Bischeri: [122, 306],
    Barbadori: [318, 36],
    Ridolfi: [336, 176],
    Tornabuoni: [366, 262],
    Medici: [452, 122],
    Guadagni: [418, 350],
    Albizzi: [528, 232],
    Ginori: [620, 268],
    Lamberteschi: [566, 356],
    Acciaiuoli: [456, 24],
    Salviati: [564, 90],
    Pazzi: [616, 22],
  },
};

export const NARROW: Layout = {
  name: "narrow",
  width: 354,
  height: 436,
  font: 12,
  letter: 6.5,
  pad: 14,
  tall: 28,
  at: {
    Castellani: [52, 74],
    Peruzzi: [30, 178],
    Strozzi: [112, 190],
    Bischeri: [58, 296],
    Barbadori: [128, 18],
    Ridolfi: [158, 146],
    Tornabuoni: [210, 236],
    Medici: [237, 88],
    Guadagni: [194, 338],
    Albizzi: [290, 212],
    Ginori: [326, 282],
    Lamberteschi: [280, 416],
    Acciaiuoli: [232, 18],
    Salviati: [321, 98],
    Pazzi: [328, 18],
  },
};

export const boxWidth = (l: Layout, family: string): number => family.length * l.letter + l.pad;

export const middle = (l: Layout, i: number): Point => {
  const [a, b] = MARRIAGES[i].map((f) => l.at[f]);
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
};

/** The numbers drawn on a group: its worth, and a 0 on a claim that adds nothing. */
export function marks(l: Layout, g: Group): { at: Point; text: string }[] {
  if (g.claims.length < 3) return g.claims.map((c, i) => ({ at: middle(l, c), text: i ? "0" : "1" }));
  const xs = g.families.map((f) => l.at[f]);
  return [{ at: [(xs[0][0] + xs[1][0] + xs[2][0]) / 3, (xs[0][1] + xs[1][1] + xs[2][1]) / 3], text: "2" }];
}

