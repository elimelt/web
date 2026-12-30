// An upload in parts, one connection to a part. A connection may have only so
// much under way before the other end confirms it, which gives it a speed of
// its own; all connections share the link.

/** MB */
export const PART = 8;
export const MOST = 60;

export interface Net {
  /** What the link carries, MB/s. */
  link: number;
  /** What the other end lets one connection have unconfirmed, MB. */
  window: number;
  /** Seconds until a confirmation is back. */
  trip: number;
}

export const NETS: Record<string, Net & { name: string }> = {
  now: { name: "as it is", link: 100, window: 2, trip: 0.1 },
  far: { name: "answers take ten times as long", link: 100, window: 2, trip: 1 },
  thin: { name: "carries ten times less", link: 10, window: 2, trip: 0.1 },
};

/** MB/s of a connection that has the link to itself. */
export const alone = (net: Net): number => Math.min(net.link, net.window / net.trip);
/** MB/s of n connections together. */
export const rate = (net: Net, n: number): number => Math.min(net.link, n * alone(net));
/** Parts that fill the link; any more only wait for each other. */
export const enough = (net: Net): number => Math.ceil(net.link / alone(net) - 1e-9);
/** Seconds that one part takes when n share the link. */
export const seconds = (net: Net, n: number): number => (n * PART) / rate(net, n);
