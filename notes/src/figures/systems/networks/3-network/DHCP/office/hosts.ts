// Hosts of an office when their DHCP server dies. Each renewed its 24-hour
// lease at half time for as long as the server lived, and at no preferred hour,
// so what it has left is spread evenly between 12 and 24 hours.
import { DAY, simulate } from "../lease/model.ts";

export const HOSTS = 24;

/** Hours until each host loses its address, soonest first. */
export const left: number[] = Array.from({ length: HOSTS }, (_, i) => {
  const sinceRenewal = ((HOSTS - i - 0.5) / HOSTS) * (DAY / 2);
  // The host's own lease starts at 0, and the server dies sinceRenewal later, for good.
  const run = simulate({ A: [[sinceRenewal, 9 * DAY]], B: [[0, 9 * DAY]] }, 2 * DAY);
  return (run.gaps[0][0] - sinceRenewal) / 3600;
});

/** How many still have an address h hours after the server died. */
export const still = (h: number): number => left.filter((l) => l > h).length;
