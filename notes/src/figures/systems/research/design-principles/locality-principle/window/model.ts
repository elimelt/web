/** W(t, T): the pages among the last T references up to and including the one at time t, counted from 1. */
export const workingSet = (refs: string, t: number, T: number): string[] => [...new Set(refs.slice(Math.max(0, t - T), t))].sort();
