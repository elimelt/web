// One pin, one load, two transistors. Volts, milliamps, kilohms, milliwatts.
// Both are the models a hand calculation uses, not measured parts.

export const SUPPLY = 5;
export const LOAD = 0.1;
/** NPN: base resistor, base drop, gain, and the least volts it can hold. */
export const NPN = { rb: 1, vbe: 0.7, beta: 100, vsat: 0.2 };
/** NMOS: mA per volt squared, and threshold. */
export const NMOS = { k: 50, vth: 1 };

export type Region = "off" | "active" | "saturation" | "triode";
export interface Point {
  v: number;
  i: number;
  region: Region;
  /** Milliwatts of heat in the transistor. */
  heat: number;
}
const point = (v: number, i: number, region: Region): Point => ({ v, i, region, heat: v * i });
/** What the 100 Ω load lets through when the transistor holds v. */
export const loadLine = (v: number): number => (SUPPLY - v) / LOAD;

export const base = (pin: number): number => Math.max(0, (pin - NPN.vbe) / NPN.rb);
export function npn(pin: number): Point {
  const ib = base(pin);
  if (ib <= 1e-9) return point(SUPPLY, 0, "off");
  const active = NPN.beta * ib;
  const v = SUPPLY - active * LOAD;
  return v > NPN.vsat ? point(v, active, "active") : point(NPN.vsat, loadLine(NPN.vsat), "saturation");
}

/** Drain current at v volts across the channel. */
export function drain(pin: number, v: number): number {
  const over = pin - NMOS.vth;
  if (over <= 0) return 0;
  return v < over ? NMOS.k * (2 * over * v - v * v) : NMOS.k * over * over;
}
export function nmos(pin: number): Point {
  const over = pin - NMOS.vth;
  if (over <= 1e-9) return point(SUPPLY, 0, "off");
  const flat = NMOS.k * over * over;
  const v = SUPPLY - flat * LOAD;
  if (v >= over) return point(v, flat, "saturation");
  // Triode: k(2·over·v − v²) = (5 − v)/R, the smaller root.
  const b = 2 * over + 1 / (NMOS.k * LOAD);
  const low = (b - Math.sqrt(b * b - (4 * SUPPLY) / (NMOS.k * LOAD))) / 2;
  return point(low, loadLine(low), "triode");
}
