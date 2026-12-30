// Team-draft interleaving, as in Chapelle, Joachims, Radlinski and Yue 2012,
// Algorithm 2. In each round a coin decides who picks first; each ranker adds
// its best result that isn't on the page yet and is credited with its clicks.

export type Team = "old" | "new";
export interface Slot {
  item: number;
  team: Team;
}

export function draft(rankings: Record<Team, number[]>, size: number, coin: () => boolean): Slot[] {
  const page: Slot[] = [];
  const has = (item: number) => page.some((s) => s.item === item);
  while (page.length < size) {
    const round: Team[] = coin() ? ["old", "new"] : ["new", "old"];
    for (const team of round) {
      if (page.length === size) break;
      const item = rankings[team].find((x) => !has(x));
      if (item === undefined) return page;
      page.push({ item, team });
    }
  }
  return page;
}

export function votes(page: Slot[], clicked: Set<number>): Record<Team, number> {
  const v = { old: 0, new: 0 };
  for (const s of page) if (clicked.has(s.item)) v[s.team]++;
  return v;
}
