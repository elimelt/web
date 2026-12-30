// One NTP exchange. The four stamps are fixed. What they can't show is how far
// ahead the server really is, so that is the free variable.

export const STAMPS = [0, 15, 16, 11] as const;

export interface Exchange {
  request: number;
  reply: number;
}

/** How long each message took, if the server's clock is `ahead` ms ahead. */
export function legs(ahead: number, [t1, t2, t3, t4] = STAMPS as readonly number[]): Exchange {
  return { request: t2 - ahead - t1, reply: t4 - (t3 - ahead) };
}

export const estimate = ([t1, t2, t3, t4] = STAMPS as readonly number[]) => ({ offset: (t2 - t1 + (t3 - t4)) / 2, delay: t4 - t1 - (t3 - t2) });

/** The offsets for which neither message arrives before it was sent. */
export function possible(stamps: readonly number[] = STAMPS): [number, number] {
  const { offset, delay } = estimate(stamps);
  return [offset - delay / 2, offset + delay / 2];
}
