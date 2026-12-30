// One message thread, kept in one log on a leader and copied by two followers.
// Seconds count from the moment you post message 6. All of it is made up.

export type Machine = "leader" | "near" | "far";
export const MACHINES: Machine[] = ["leader", "near", "far"];

/** How long after the leader a machine has applied an entry, in seconds. */
export const LAG: Record<Machine, number> = { leader: 0, near: 0.5, far: 6 };

export const THREAD: { at: number; text: string }[] = [
  { at: -300, text: "Lost: grey cat, Elm Street" },
  { at: -240, text: "Does she wear a collar?" },
  { at: -200, text: "Yes, a red one" },
  { at: -90, text: "Not in our shed" },
  { at: -3, text: "Not at the school" },
  { at: 0, text: "Saw her by the bakery" },
  { at: 1.5, text: "When was that?" },
  { at: 4, text: "Going there now" },
  { at: 7, text: "She’s home!" },
];
/** The message you wrote. */
export const YOURS = 6;

/** The position a machine has reached: how many entries of the log it has applied. */
export const position = (m: Machine, t: number): number => THREAD.filter((e) => e.at + LAG[m] <= t).length;

/** When a machine reaches a position. */
export const reaches = (m: Machine, n: number): number => (n ? THREAD[n - 1].at + LAG[m] : -Infinity);

/** A message in quotation marks, with a full stop unless it brings its own mark. */
export const quoted = (text: string): string => `“${text}”${/[?!]$/.test(text) ? "" : "."}`;
