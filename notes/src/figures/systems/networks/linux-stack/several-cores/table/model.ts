// Receive side scaling as a card does it: a Toeplitz hash over the addresses
// and ports of a packet, whose last bits pick an entry of a table of cores.

/** The example key of the RSS specification. */
export const KEY = Uint8Array.from(
  "6d5a56da255b0ec24167253d43a38fb0d0ca2bcbae7b30b477cb2da38030f20c6a42b73bbeac01fa".match(/../g)!,
  (h) => parseInt(h, 16),
);

/** Exclusive or of the 32 key bits that start at each set bit of the input. */
export function toeplitz(input: ArrayLike<number>, key: Uint8Array = KEY): number {
  let result = 0;
  let window = ((key[0] << 24) | (key[1] << 16) | (key[2] << 8) | key[3]) >>> 0;
  for (let bit = 0; bit < input.length * 8; bit++) {
    if (input[bit >> 3] & (0x80 >> (bit & 7))) result ^= window;
    const next = bit + 32;
    window = ((window << 1) | ((key[next >> 3] >> (7 - (next & 7))) & 1)) >>> 0;
  }
  return result >>> 0;
}

export interface End { ip: number[]; port: number }

/** Reads 203.0.113.9:52011, or gives null. */
export function parseEnd(text: string): End | null {
  const m = text.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}):(\d{1,5})$/);
  if (!m) return null;
  const n = m.slice(1).map(Number);
  return n.slice(0, 4).every((x) => x < 256) && n[4] > 0 && n[4] < 65536 ? { ip: n.slice(0, 4), port: n[4] } : null;
}

/** The hash of a TCP packet over IPv4: source and destination address, then the ports. */
export const flowHash = (from: End, to: End): number =>
  toeplitz([...from.ip, ...to.ip, from.port >> 8, from.port & 255, to.port >> 8, to.port & 255]);

export const SERVER: End = { ip: [192, 0, 2, 10], port: 443 };
export const CORES = 4;
export const ENTRIES = 16;

export interface Flow { name: string; from: string; load: number }
export interface State { flows: Flow[]; table: number[]; picked: number; last: Move | null }

export const defaultTable = (): number[] => Array.from({ length: ENTRIES }, (_, i) => i % CORES);

/** Made-up clients and loads. The ports were searched for, so that the hash crowds one core. */
export const FLOWS: Flow[] = [
  { name: "A", from: "198.51.100.23:52169", load: 60 },
  { name: "B", from: "203.0.113.77:60270", load: 50 },
  { name: "C", from: "198.51.100.140:56085", load: 35 },
  { name: "D", from: "203.0.113.9:60333", load: 20 },
  { name: "E", from: "198.51.100.8:60253", load: 10 },
  { name: "F", from: "203.0.113.201:60170", load: 15 },
  { name: "G", from: "198.51.100.61:52174", load: 20 },
  { name: "H", from: "203.0.113.34:60258", load: 15 },
];

export const opening = (): State => ({ flows: FLOWS.map((f) => ({ ...f })), table: defaultTable(), picked: 0, last: null });

export const hashOf = (f: Flow): number => flowHash(parseEnd(f.from)!, SERVER);
export const entryOf = (f: Flow): number => hashOf(f) % ENTRIES;

/** What each core is asked to do, in percent of what it can do. */
export function loads(s: State): number[] {
  const out = Array<number>(CORES).fill(0);
  for (const f of s.flows) out[s.table[entryOf(f)]] += f.load;
  return out;
}

export const handled = (perCore: number[]): number => perCore.reduce((sum, l) => sum + Math.min(100, l), 0);

/** The most that any table could handle: every way to share the entries in use among the cores. */
export function best(flows: Flow[]): number {
  const byEntry = new Map<number, number>();
  for (const f of flows) byEntry.set(entryOf(f), (byEntry.get(entryOf(f)) ?? 0) + f.load);
  const items = [...byEntry.values()].sort((a, b) => b - a);
  const total = items.reduce((a, b) => a + b, 0);
  const cores = Array<number>(CORES).fill(0);
  let found = 0;
  const place = (i: number): void => {
    if (found === total) return;
    if (i === items.length) {
      found = Math.max(found, handled(cores));
      return;
    }
    const seen = new Set<number>();
    for (let c = 0; c < CORES; c++) {
      if (seen.has(cores[c])) continue; // cores with equal load are interchangeable
      seen.add(cores[c]);
      cores[c] += items[i];
      place(i + 1);
      cores[c] -= items[i];
    }
  };
  place(0);
  return found;
}

export interface Move { entry: number; from: number; to: number; flows: string[] }

/** Points an entry at another core. Its flows go along. */
export function moveEntry(s: State, entry: number, to: number): State {
  const flows = s.flows.filter((f) => entryOf(f) === entry).map((f) => f.name);
  return { ...s, table: s.table.map((c, i) => (i === entry ? to : c)), last: { entry, from: s.table[entry], to, flows } };
}

/** The states that the text names. */
export function named(state: string): State {
  const s = opening();
  const set = (entries: Record<number, number>): void => { for (const [e, c] of Object.entries(entries)) s.table[Number(e)] = c; };
  if (state === "solved") set({ 0x9: 2, 0xd: 2 });
  if (state === "big") {
    // every other flow fits on three cores, and A has the fourth to itself
    set({ 0x9: 2, 0xd: 0, 0xe: 3 });
    s.flows[0].load = 130;
  }
  if (state === "port") s.flows[0].from = "198.51.100.23:52170";
  return s;
}
