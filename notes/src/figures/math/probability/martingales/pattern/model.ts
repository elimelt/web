// Gamblers who each bet on a pattern in fair random bits, one new gambler per
// bit. What they hold when the pattern first appears is the mean waiting time.

export const LONGEST = 12;
export const START = "1010";

export interface Gambler {
  /** How many of the last bits this gambler has bet on. */
  bets: number;
  /** Number of the bet that was lost, counted from 1, or 0 if all were won. */
  lost: number;
  holds: number;
}

export const clean = (text: string): string => text.replace(/[^01]/g, "").slice(0, LONGEST);

/** Those who came during the last bits, the first to come first. */
export function gamblers(pattern: string): Gambler[] {
  return Array.from({ length: pattern.length }, (_, start) => {
    const bets = pattern.length - start;
    let lost = 0;
    for (let i = 0; i < bets && !lost; i++) if (pattern[start + i] !== pattern[i]) lost = i + 1;
    return { bets, lost, holds: lost ? 0 : 2 ** bets };
  });
}

export const wait = (pattern: string): number => gamblers(pattern).reduce((sum, g) => sum + g.holds, 0);
