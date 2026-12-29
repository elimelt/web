// How long one transfer takes, and what share of that time the link spends on
// it. The rule is transfer.py's: packets leave in windows of 10, 20, 40, ...
// and the next window waits for the first acknowledgement of this one, or for
// this one to finish, whichever is later. An open connection's window is
// already large enough, so everything leaves at once.

export const DATA = 1448;
export const PACKET = 1500;

export interface Transfer {
  /** bytes */
  size: number;
  /** bits per second */
  rate: number;
  /** seconds */
  rtt: number;
  /** a new connection, handshake and slow start included */
  fresh: boolean;
}

export interface Trip {
  /** seconds from the start to the last byte */
  time: number;
  /** when packets of this transfer arrive, as [from, to] in seconds */
  busy: [number, number][];
}

export function trip({ size, rate, rtt, fresh }: Transfer): Trip {
  let packets = Math.max(1, Math.ceil(size / DATA));
  let window = fresh ? 10 : Infinity;
  const one = (PACKET * 8) / rate;
  let t = fresh ? 2 * rtt : rtt;
  const busy: [number, number][] = [];
  const send = (n: number) => {
    const last = busy.at(-1);
    if (last && t - last[1] < 1e-9 * t) last[1] = t + n * one;
    else busy.push([t, t + n * one]);
  };
  while (packets > window) {
    send(window);
    t += Math.max(one + rtt, window * one);
    packets -= window;
    window *= 2;
  }
  send(packets);
  return { time: t + packets * one, busy };
}

export const sending = (size: number, rate: number): number => (Math.max(1, Math.ceil(size / DATA)) * PACKET * 8) / rate;

/** The share of the transfer's time in which the link carries it. */
export const share = (t: Transfer): number => sending(t.size, t.rate) / trip(t).time;

/** Bandwidth-delay product in bytes. */
export const bdp = (t: Pick<Transfer, "rate" | "rtt">): number => (t.rate * t.rtt) / 8;

export const faster = (t: Transfer): Transfer => ({ ...t, rate: t.rate * 10 });
export const nearer = (t: Transfer): Transfer => ({ ...t, rtt: t.rtt / 10 });

/** Edges of the map's shades. */
export const EDGES = [0.05, 0.1, 0.25, 0.5, 0.75, 0.9];
export const band = (s: number): number => EDGES.filter((e) => s >= e).length;

/**
 * The bandwidth-delay product at which a transfer of this size keeps the link
 * busy for the share s. The share depends on size and product alone, and
 * falls as the product grows, so a bisection finds it.
 */
export function productAt(size: number, s: number, fresh: boolean): number {
  let lo = 0;
  let hi = 14;
  for (let i = 0; i < 44; i++) {
    const mid = (lo + hi) / 2;
    if (share({ size, rate: 8 * 10 ** mid, rtt: 1, fresh }) >= s) lo = mid;
    else hi = mid;
  }
  return 10 ** lo;
}

/**
 * The bandwidth-delay product at which ten times the rate and a tenth of the
 * round trip make a transfer of this size equally fast. Below it the faster
 * link gains more, above it the shorter round trip.
 */
export function balanceAt(size: number, fresh: boolean): number {
  let lo = 0;
  let hi = 14;
  for (let i = 0; i < 44; i++) {
    const mid = (lo + hi) / 2;
    const t = { size, rate: 8 * 10 ** mid, rtt: 1, fresh };
    if (trip(faster(t)).time < trip(nearer(t)).time) lo = mid;
    else hi = mid;
  }
  return 10 ** lo;
}

// ---------- reading and writing quantities ----------

export type Unit = [name: string, value: number];
export const SIZE: Unit[] = [["GB", 1e9], ["MB", 1e6], ["KB", 1e3], ["B", 1]];
export const RATE: Unit[] = [["Gbit/s", 1e9], ["Mbit/s", 1e6], ["kbit/s", 1e3]];
export const TIME: Unit[] = [["s", 1], ["ms", 1e-3]];

const three = (x: number): string => String(+x.toPrecision(3));

export function write(x: number, units: Unit[]): string {
  const [name, value] = units.find(([, v]) => +(x / v).toPrecision(3) >= 1) ?? units.at(-1)!;
  return `${three(x / value)} ${name}`;
}

/** Reads "3 MB", "1.5m", "100 Mbit/s", "20". A bare number takes the unit of what was there. */
export function read(text: string, units: Unit[], was: number, [min, max]: [number, number]): number | null {
  const m = text.trim().match(/^(\d*[.,]?\d+)\s*([a-z/]*)$/i);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  const word = m[2].toLowerCase();
  const old = write(was, units).split(" ")[1];
  const unit = word ? units.find(([u]) => u.toLowerCase() === word) ?? units.find(([u]) => shapes(u).includes(word)) : units.find(([u]) => u === old);
  if (!unit) return null;
  const x = n * unit[1];
  return x > 0 ? Math.min(max, Math.max(min, x)) : null;
}

const shapes = (u: string): string[] => {
  const p = u[0].toLowerCase();
  if (u.endsWith("bit/s")) return [p, `${p}bit`, `${p}bps`, `${p}b`, `${p}b/s`, `${p}bits/s`];
  if (u.endsWith("B")) return u === "B" ? ["bytes", "byte"] : [p, `${p}ib`];
  return u === "ms" ? ["m", "msec"] : ["sec"];
};

export const LIMITS = { size: [1, 1e10], rate: [1e4, 1e12], rtt: [1e-5, 10] } satisfies Record<string, [number, number]>;

export function clock(s: number): string {
  if (s >= 0.9995) return `${s >= 100 ? s.toFixed(0) : s >= 10 ? s.toFixed(1) : s.toFixed(2)} s`;
  const ms = s * 1e3;
  return `${ms >= 9.95 ? ms.toFixed(0) : ms >= 0.0995 ? ms.toFixed(1) : ms.toFixed(3)} ms`;
}

export const times = (x: number): string => `${x >= 9.95 ? "10" : x.toFixed(1)}×`;

/** "1 MB, 100 Mbit/s, 100 ms, new" as the text's phrases name a state. */
export function state(s: string): Transfer {
  const [size, rate, rtt, kind] = s.split(",");
  return { size: read(size, SIZE, 1e6, [1, 1e12])!, rate: read(rate, RATE, 1e8, [1, 1e13])!, rtt: read(rtt, TIME, 0.1, [1e-9, 1e3])!, fresh: kind.trim() === "new" };
}

export const START: Transfer = { size: 1e6, rate: 1e8, rtt: 0.1, fresh: true };
