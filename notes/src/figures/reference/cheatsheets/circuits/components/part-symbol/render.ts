// One part as a schematic shows it, small enough for a table cell.

import { acSource, capacitor, currentSource, diode, drawing, inductor, nmos, npn, opamp, pmos, pnp, resistor, source, text, type Point } from "#lib/schematic.ts";

const [A, B]: [Point, Point] = [[6, 24], [78, 24]];
const small = (at: Point, s: string): string => text(at, s, { size: 13, role: "dim" });
const flat = (body: string, label: string, high = 26): string => drawing([0, 24 - high / 2, 84, high], label, body);
const tall = (body: string, label: string, a: string, b: string, c: string): string =>
  drawing([0, 0, 84, 76], label, body, small([6, 38], a), small([64, 14], b), small([64, 64], c));

const PARTS = {
  resistor: () => flat(resistor(A, B), "resistor"),
  capacitor: () => flat(capacitor(A, B), "capacitor"),
  polarised: () => flat(capacitor(A, B) + `<path d="M26 13H34M30 9V17" stroke-width="1.3"/>`, "polarised capacitor, plus on the left"),
  inductor: () => flat(inductor(A, B), "inductor"),
  voltage: () => flat(source(A, B), "voltage source, plus on the left", 38),
  current: () => flat(currentSource(A, B), "current source, arrow to the right", 38),
  sine: () => flat(acSource(A, B), "sine wave source", 38),
  diode: () => flat(diode(A, B), "diode, anode on the left, arrow and current to the right"),
  zener: () => flat(diode(A, B, { zener: true }), "Zener diode, anode on the left"),
  npn: () => tall(npn([42, 38]), "NPN transistor: arrow out of the emitter", "B", "C", "E"),
  pnp: () => tall(pnp([42, 38]), "PNP transistor: arrow into the emitter", "B", "E", "C"),
  nmos: () => tall(nmos([42, 38]), "NMOS transistor: arrow out of the source", "G", "D", "S"),
  pmos: () => tall(pmos([42, 38], { bubble: true }), "PMOS transistor: arrow in at the source, circle on the gate", "G", "S", "D"),
  opamp: () => drawing([0, 4, 84, 68], "op-amp", opamp([42, 38])),
} as const;

export type Part = keyof typeof PARTS;
export const NAMES = Object.keys(PARTS) as Part[];
export const symbol = (p: Part): string => PARTS[p]();
