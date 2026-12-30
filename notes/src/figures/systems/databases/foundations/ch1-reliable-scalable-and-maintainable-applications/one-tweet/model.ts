// How many cache writes one tweet causes, and how long they take at the rate
// of the whole system. The four inputs are the averages in the book's chapter 1.

export const TWEETS_PER_SECOND = 4_600;
export const FOLLOWERS_ON_AVERAGE = 75;
export const LARGEST_ACCOUNT = 30_000_000;
export const GOAL_SECONDS = 5;

/** Cache writes a second, all tweets together. */
export const WRITES_PER_SECOND = TWEETS_PER_SECOND * FOLLOWERS_ON_AVERAGE;

/** Seconds that one tweet takes if it has all of those writes to itself. */
export const secondsFor = (followers: number): number => followers / WRITES_PER_SECOND;

/** The most followers a tweet can reach within a number of seconds. */
export const reach = (seconds: number): number => seconds * WRITES_PER_SECOND;

/** Side of an average tweet's square when one second of writes is a square of side 1. */
export const SPECK = 1 / Math.sqrt(TWEETS_PER_SECOND);

/** One entry for each second a tweet takes: the part of that second it fills. */
export function blocks(followers: number): number[] {
  const seconds = secondsFor(followers);
  return Array.from({ length: Math.ceil(seconds) }, (_, i) => Math.min(1, seconds - i));
}
