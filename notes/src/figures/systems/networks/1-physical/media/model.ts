// Loss over distance. Cables and glass take the same share of the power on every
// metre; in the open, the same power is spread over an ever larger sphere.

export type Key = "radio" | "cat6a" | "cat5e" | "coax" | "multi" | "single";

export interface Medium {
  name: string;
  /** Frequency or wavelength at which the loss holds. */
  at: string;
  /** dB lost over d metres. */
  loss: (d: number) => number;
}

/** Highest insertion loss TIA-568 allows a category 5e cable, dB per 100 m, f in MHz up to 100. */
export const cat5e = (f: number): number => 1.967 * Math.sqrt(f) + 0.023 * f + 0.05 / Math.sqrt(f);

/** ITU-R P.525: between two antennas that favour no direction, f in MHz, d in metres. */
export const freeSpace = (f: number, d: number): number => 20 * Math.log10((4 * Math.PI * d * f * 1e6) / 299_792_458);

/** Fixed losses in dB per km, from the data sheets the note links. */
export const PER_KM = { cat6a: 401, coax: 200.5, multi: 2.3, single: 0.18 };

const line = (perKm: number) => (d: number) => (perKm * d) / 1000;

export const MEDIA: Record<Key, Medium> = {
  radio: { name: "Radio", at: "2.4 GHz", loss: (d) => freeSpace(2400, d) },
  cat6a: { name: "Twisted pair, Cat 6A", at: "400 MHz", loss: line(PER_KM.cat6a) },
  cat5e: { name: "Twisted pair, Cat 5e", at: "100 MHz", loss: line(10 * cat5e(100)) },
  coax: { name: "Coaxial cable, RG-6", at: "1 GHz", loss: line(PER_KM.coax) },
  multi: { name: "Multi-mode fibre", at: "850 nm", loss: line(PER_KM.multi) },
  single: { name: "Single-mode fibre", at: "1550 nm", loss: line(PER_KM.single) },
};
export const ORDER: Key[] = ["radio", "cat6a", "cat5e", "coax", "multi", "single"];

/** Metres after which `db` are lost. */
export function reach(loss: (d: number) => number, db: number): number {
  let [lo, hi] = [1e-3, 1e9];
  for (let i = 0; i < 200; i++) {
    const mid = Math.sqrt(lo * hi);
    if (loss(mid) < db) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Metres beyond which a cable loses more than radio does in the open. */
export function overtaken(cable: Key): number {
  let [lo, hi] = [10, 1e8];
  for (let i = 0; i < 200; i++) {
    const mid = Math.sqrt(lo * hi);
    if (MEDIA[cable].loss(mid) < MEDIA.radio.loss(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function length(m: number): string {
  if (m < 1) return `${Math.round(m * 100)} cm`;
  if (m < 1000) return `${Math.round(m)} m`;
  return `${Math.round(m / 1000)} km`;
}
