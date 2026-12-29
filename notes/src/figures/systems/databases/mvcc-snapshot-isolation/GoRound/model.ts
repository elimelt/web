// Three transactions in every order of their queries and commits. W, D, R is
// the first query of the withdrawal, the deposit and the report, and w, d, r
// its commit. What they saw and which one fails is recorded by circle.py.

import recorded from "./orders.json" with { type: "json" };

export type Who = "R" | "W" | "D";
export interface Arrow { from: Who; to: Who; missed: boolean }

export const START = "WDdwRr";
export const ROUND = "WDdRwr";
export const full: Record<Who, string> = { R: "report", W: "withdrawal", D: "deposit" };
export const whos: Who[] = ["R", "W", "D"];
export const orders = Object.keys(recorded);

export const known = (order: string): boolean => order in recorded;
/** What the server returned at repeatable read, and whom it failed at serializable. */
export function answers(order: string): { withdrawal: number; report: number; fails: string } {
  const [withdrawal, report, fails] = (recorded as unknown as Record<string, [number, number, string]>)[order];
  return { withdrawal, report, fails };
}

/** Whether the snapshot is too old to show what the writer wrote. */
const misses = (order: string, reader: Who, writer: Who): boolean => order.indexOf(reader) < order.indexOf(writer.toLowerCase());

/** An arrow leads from the transaction that must come first. */
export function arrows(order: string): Arrow[] {
  return ([["R", "W"], ["W", "D"], ["R", "D"]] as [Who, Who][]).map(([reader, writer]) =>
    misses(order, reader, writer) ? { from: reader, to: writer, missed: true } : { from: writer, to: reader, missed: false },
  );
}

/** The one order the arrows allow, or null if they go round. */
export function explained(order: string): Who[] | null {
  const before = (w: Who) => arrows(order).filter((a) => a.to === w).length;
  const sorted = [...whos].sort((a, b) => before(a) - before(b));
  return sorted.every((w, i) => before(w) === i) ? sorted : null;
}

/** Moves one end to a place among the six; nothing commits before its own query. */
export function move(order: string, end: string, to: number): string {
  const rest = order.replace(end, "");
  const other = end === end.toUpperCase() ? end.toLowerCase() : end.toUpperCase();
  const at = rest.indexOf(other);
  const place = end === end.toUpperCase() ? Math.min(to, at) : Math.max(to, at + 1);
  const i = Math.max(0, Math.min(5, place));
  return rest.slice(0, i) + end + rest.slice(i);
}
