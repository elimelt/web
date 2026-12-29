// The visibility rule of PostgreSQL, on a page recorded from a server. The
// same rule in Python is printed in the note and tested against PostgreSQL.

import page from "./page.json" with { type: "json" };

export type Fate = "committed" | "aborted" | "in progress";
export interface Line { lp: number; name: string; balance: number; xmin: number; xmax: number }
export interface Session { snapshot: string; me: number | null; returned: { lp: number; name: string; balance: number }[] }
export interface Verdict { seen: boolean; why: string }

export const lines = page.lines as Line[];
export const fate = page.fate as Record<string, Fate>;
/** The recorded sessions; the server's "new" one is D on the page. */
export const sessions: Record<string, Session> = { A: page.sessions.A, B: page.sessions.B, C: page.sessions.C, D: page.sessions.new };
export const names = Object.keys(sessions);
export const ids = Object.keys(fate).map(Number);

interface Snap { xmin: number; xmax: number; xip: number[] }
export const parse = (s: string): Snap => {
  const [xmin, xmax, xip] = s.split(":");
  return { xmin: +xmin, xmax: +xmax, xip: xip ? xip.split(",").map(Number) : [] };
};

/** Null if transaction x counts as done for the session, else why it doesn't. */
export function missing(x: number, s: Session): string | null {
  if (x === s.me) return null;
  const snap = parse(s.snapshot);
  // An id that rolled back never counts, so say that first: it is the reason that lasts.
  if (fate[x] === "aborted") return `${x} was rolled back`;
  if (x >= snap.xmax) return `${x} came later`;
  if (snap.xip.includes(x)) return `${x} was still running`;
  return null;
}

export function verdict(l: Line, name: string): Verdict {
  const s = sessions[name];
  const no = missing(l.xmin, s);
  if (no) return { seen: false, why: no };
  if (!l.xmax) return { seen: true, why: l.xmin === s.me ? `${name} is ${l.xmin}` : "never replaced" };
  const kept = missing(l.xmax, s);
  if (kept) return { seen: true, why: `replacement ignored: ${kept}` };
  return { seen: false, why: l.xmax === s.me ? `${name} replaced it` : `replaced by ${l.xmax}` };
}
