// Two offices whose DHCP server fails on Friday at 18:00, with 24-hour leases.
import { DAY, HOUR, simulate } from "../lease/model.ts";

export const HOSTS = 12;

/** Hours a host keeps its address if it got a new lease `since` seconds before the server died for good. */
const keeps = (since: number): number =>
  (simulate({ A: [[since, 9 * DAY]], B: [[0, 9 * DAY]] }, 2 * DAY).gaps[0][0] - since) / HOUR;

/**
 * Always on: each host renewed at half time for as long as the server lived, and
 * at no preferred hour, so its last renewal was up to 12 hours ago, evenly spread.
 */
export const always: number[] = Array.from({ length: HOSTS }, (_, i) => keeps(((HOSTS - i - 0.5) / HOSTS) * (DAY / 2)));

/** All switched on at nine on Friday morning. */
export const atNine: number[] = Array.from({ length: HOSTS }, () => keeps(9 * HOUR));

/** How many of these still have an address h hours after the server died. */
export const still = (left: number[], h: number): number => left.filter((l) => l > h).length;
