// How often a resolver goes back to a zone's server for one name.

export const RATE = 10;
export const TTLS: [seconds: number, words: string][] = [
  [60, "1 minute"],
  [300, "5 minutes"],
  [3600, "1 hour"],
  [86400, "1 day"],
];

/** Lookups per query sent: the one that misses, and those during the TTL it starts. */
export const perQuery = (ttl: number, rate = RATE): number => 1 + rate * ttl;
