export type Entry = { term: number };

// Voter: does the candidate's log end at least as late
// as mine?
export function grants(mine: Entry[], theirs: Entry[]) {
  const a = mine.at(-1)?.term ?? 0;
  const b = theirs.at(-1)?.term ?? 0;
  return b > a || (b === a && theirs.length >= mine.length);
}

// Follower: take what the leader sent after entry prev,
// if my log has the leader's entry there. Null tells the
// leader to go back one. Entries count from 1 and the
// array from 0, so log[prev] is the place after prev.
export function append(
  log: Entry[], prev: number, prevTerm: number, sent: Entry[],
) {
  if (prev > 0 && log[prev - 1]?.term !== prevTerm) return null;
  for (const entry of sent) {
    if (log[prev]?.term !== entry.term)
      log = [...log.slice(0, prev), entry];
    prev++;
  }
  return log;
}

// Leader: how far is my log committed? stored[i] is how
// much of it server i holds, and one of them is me.
export function commit(
  log: Entry[], term: number, stored: number[], before: number,
) {
  const majority = Math.floor(stored.length / 2) + 1;
  const n = stored.toSorted((x, y) => y - x)[majority - 1];
  return log[n - 1]?.term === term ? Math.max(n, before) : before;
}
