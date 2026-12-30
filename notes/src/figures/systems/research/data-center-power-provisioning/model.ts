// Table 3 of Fan, Weber and Barroso (ISCA 2007), and what follows from it.
// Every draw is a percentage of the sum of the servers' own measured peaks.

export interface Group { name: string; average: number; peak: number }

export const GROUPS: Group[] = [
  { name: "Websearch", average: 68.0, peak: 93.5 },
  { name: "Webmail", average: 77.8, peak: 86.5 },
  { name: "Mapreduce", average: 69.6, peak: 90.1 },
  { name: "All three", average: 72.1, peak: 85.4 },
  { name: "Real datacenter", average: 59.5, peak: 71.9 },
];

/** Idle draw of the paper's servers, about half of their peak. */
export const IDLE = 50;

/** More machines that fit, in percent, when the group peaks here. */
export const room = (peak: number): number => 100 * (100 / peak - 1);

/** Points above its average that a group of independent servers passes in
 *  any of `windows` readings with probability at most `risk` (Hoeffding). */
export const chanceReach = (servers: number, windows: number, risk: number): number =>
  (100 - IDLE) * Math.sqrt(Math.log(windows / risk) / (2 * servers));

/** What the figure marks: 5,000 servers, half a year of 10-minute readings. */
export const WINDOWS = 183 * 24 * 6;
export const CHANCE = chanceReach(5000, WINDOWS, 0.003);

/** The same load on servers with the same peak that idle at `idle` percent. */
export const atIdle = (draw: number, idle: number): number =>
  100 - ((100 - draw) * (100 - idle)) / (100 - IDLE);
