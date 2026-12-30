// CISA's deadlines from four yes-or-no questions (Binding Operational
// Directive 26-04, Table 1), and a made-up museum's findings put in that order.

export interface Facts { reachable: boolean; listed: boolean; auto: boolean; total: boolean }
export type Due = "3+" | "3" | "14" | "60" | "upgrade";

// One line for each pair of answers about the machine and the list; in it, the
// answers "automated, full control": no no, no yes, yes no, yes yes.
const TABLE: Record<string, Due[]> = {
  "reachable listed": ["14", "3+", "3", "3+"],
  "reachable -": ["60", "14", "14", "3"],
  "- listed": ["14", "14", "14", "3+"],
  "- -": ["upgrade", "upgrade", "60", "60"],
};

export const due = (f: Facts): Due => TABLE[`${f.reachable ? "reachable" : "-"} ${f.listed ? "listed" : "-"}`][(f.auto ? 2 : 0) + (f.total ? 1 : 0)];

export const days = (d: Due): number => (d === "upgrade" ? Infinity : parseInt(d, 10));

export interface Finding extends Facts { id: string; name: string; what: string; score: number }

// The scores are those of CVSS 3.1 for flaws like these, worked out from their
// vectors: films AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H;
// archive AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H;
// shop AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:L/A:N;
// badges AV:N/AC:L/PR:N/UI:R/S:U/C:H/I:H/A:N;
// laptops AV:L/AC:L/PR:N/UI:R/S:U/C:H/I:H/A:H;
// gateway AV:N/AC:L/PR:H/UI:N/S:U/C:H/I:H/A:H;
// site AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N.
export const FINDINGS: Finding[] = [
  { id: "films", name: "Film player in hall 2", what: "obeys anyone on its own network", score: 10, reachable: false, listed: false, auto: true, total: true },
  { id: "archive", name: "Collection database", what: "any signed-in user can become its administrator", score: 8.8, reachable: false, listed: false, auto: false, total: true },
  { id: "shop", name: "Ticket shop", what: "shows and changes orders without a login", score: 8.2, reachable: true, listed: false, auto: true, total: false },
  { id: "badges", name: "Badge printer", what: "a crafted web page can copy and change badges", score: 8.1, reachable: false, listed: false, auto: false, total: false },
  { id: "laptops", name: "Office laptops", what: "a crafted document runs a program", score: 7.8, reachable: false, listed: true, auto: false, total: true },
  { id: "gateway", name: "Remote access gateway", what: "an administrator's login lets you run programs on it", score: 7.2, reachable: true, listed: true, auto: false, total: true },
  { id: "site", name: "Museum website", what: "a crafted link changes what a visitor sees", score: 6.1, reachable: true, listed: false, auto: false, total: false },
];

/** Soonest deadline first; within a deadline, what is listed, then the higher score. */
export function queue(all: Finding[]): Finding[] {
  const rank = (d: Due): number => (d === "3+" ? 0 : d === "3" ? 1 : days(d));
  const by = (f: Finding): number => Math.min(rank(due(f)), 1e6);
  return [...all].sort((a, b) => by(a) - by(b) || Number(b.listed) - Number(a.listed) || b.score - a.score);
}

/** "gateway:-reachable shop:+listed" changes two answers of the starting state. */
export function parse(state: string): Finding[] {
  const all = FINDINGS.map((f) => ({ ...f }));
  for (const word of state.split(" ")) {
    const m = /^(\w+):([+-])(reachable|listed)$/.exec(word);
    const f = m && all.find((x) => x.id === m[1]);
    if (m && f) f[m[3] as "reachable" | "listed"] = m[2] === "+";
  }
  return all;
}
