// 118 names in a 16-register HyperLogLog, with the hash that Redis uses.
// Checked against elements.py, which computes the same thing its own way.

export const REGISTERS = 16;
const ALPHA = 0.673; // Flajolet et al. (2007), Figure 3, for 16 registers

/** Symbol and name, in order of atomic number. */
export const ELEMENTS: [symbol: string, name: string][] = `H Hydrogen He Helium Li Lithium Be Beryllium B Boron C Carbon N Nitrogen O Oxygen F Fluorine Ne Neon Na Sodium Mg Magnesium Al Aluminium Si Silicon P Phosphorus S Sulfur Cl Chlorine Ar Argon K Potassium Ca Calcium Sc Scandium Ti Titanium V Vanadium Cr Chromium Mn Manganese Fe Iron Co Cobalt Ni Nickel Cu Copper Zn Zinc Ga Gallium Ge Germanium As Arsenic Se Selenium Br Bromine Kr Krypton Rb Rubidium Sr Strontium Y Yttrium Zr Zirconium Nb Niobium Mo Molybdenum Tc Technetium Ru Ruthenium Rh Rhodium Pd Palladium Ag Silver Cd Cadmium In Indium Sn Tin Sb Antimony Te Tellurium I Iodine Xe Xenon Cs Caesium Ba Barium La Lanthanum Ce Cerium Pr Praseodymium Nd Neodymium Pm Promethium Sm Samarium Eu Europium Gd Gadolinium Tb Terbium Dy Dysprosium Ho Holmium Er Erbium Tm Thulium Yb Ytterbium Lu Lutetium Hf Hafnium Ta Tantalum W Tungsten Re Rhenium Os Osmium Ir Iridium Pt Platinum Au Gold Hg Mercury Tl Thallium Pb Lead Bi Bismuth Po Polonium At Astatine Rn Radon Fr Francium Ra Radium Ac Actinium Th Thorium Pa Protactinium U Uranium Np Neptunium Pu Plutonium Am Americium Cm Curium Bk Berkelium Cf Californium Es Einsteinium Fm Fermium Md Mendelevium No Nobelium Lr Lawrencium Rf Rutherfordium Db Dubnium Sg Seaborgium Bh Bohrium Hs Hassium Mt Meitnerium Ds Darmstadtium Rg Roentgenium Cn Copernicium Nh Nihonium Fl Flerovium Mc Moscovium Lv Livermorium Ts Tennessine Og Oganesson`
  .split(" ")
  .reduce<[string, string][]>((all, word, i, words) => (i % 2 ? all : [...all, [word, words[i + 1]]]), []);

const M = 0xc6a4a7935bd1e995n;
const u64 = (x: bigint) => BigInt.asUintN(64, x);

/** MurmurHash64A with Redis's seed. */
function murmur(text: string): bigint {
  const bytes = new TextEncoder().encode(text);
  const word = (from: number, to: number) => bytes.slice(from, to).reduceRight((v, b) => (v << 8n) | BigInt(b), 0n);
  const whole = bytes.length & ~7;
  let h = 0xadc83b19n ^ u64(BigInt(bytes.length) * M);
  for (let i = 0; i < whole; i += 8) {
    let k = u64(word(i, i + 8) * M);
    k = u64((k ^ (k >> 47n)) * M);
    h = u64((h ^ k) * M);
  }
  if (whole < bytes.length) h = u64((h ^ word(whole, bytes.length)) * M);
  h = u64((h ^ (h >> 47n)) * M);
  return h ^ (h >> 47n);
}

/** The low 4 bits choose the register; the rank is 1 + the zeros that follow. */
export function place(name: string): { register: number; rank: number } {
  const v = murmur(name);
  let rank = 1;
  for (let rest = v >> 4n; !(rest & 1n) && rank < 61; rest >>= 1n) rank++;
  return { register: Number(v & 15n), rank };
}

export const PLACES = ELEMENTS.map(([, name]) => place(name));

/** What the registers hold after seeing the elements in `left`. */
export function registers(left: Iterable<number>): number[] {
  const held = Array<number>(REGISTERS).fill(0);
  for (const i of left) held[PLACES[i].register] = Math.max(held[PLACES[i].register], PLACES[i].rank);
  return held;
}

export function estimate(held: number[]): number {
  const m = held.length;
  const empty = held.filter((r) => r === 0).length;
  const raw = (ALPHA * m * m) / held.reduce((sum, r) => sum + 2 ** -r, 0);
  return raw <= 2.5 * m && empty ? m * Math.log(m / empty) : raw;
}

export const ALL = ELEMENTS.map((_, i) => i);
export const FULL = registers(ALL);

/** One name for every register, the first that reaches its value. */
export const WITNESSES = FULL.map((rank, r) => PLACES.findIndex((p) => p.register === r && p.rank === rank));

/** Row and column in the periodic table, the f-block on two rows of its own. */
export function cell(i: number): { row: number; column: number } {
  const z = i + 1;
  if (z === 1) return { row: 1, column: 1 };
  if (z === 2) return { row: 1, column: 18 };
  const starts = [3, 11, 19, 37, 55, 87, 119];
  const period = starts.findIndex((s) => z < s) + 1;
  const nth = z - starts[period - 2]; // 0 for the first of its period
  if (period <= 3) return { row: period, column: nth < 2 ? nth + 1 : nth + 11 };
  if (period <= 5 || nth < 2) return { row: period, column: nth + 1 };
  if (nth < 16) return { row: period + 2, column: nth + 1 };
  return { row: period, column: nth - 13 };
}
