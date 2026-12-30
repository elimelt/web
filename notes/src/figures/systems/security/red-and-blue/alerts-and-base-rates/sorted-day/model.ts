// The made-up day drawn by day.py, counted for a line, a number of intruders
// and with or without a decoy account.
import day from "../../../../../../../content/systems/security/red-and-blue/alerts-and-base-rates-experiments/day.json" with { type: "json" };

export const SIGN_INS = 5000;
export const MINUTES = 15;
export const RARITY = [1, 5, 50, 500];
/** Every total that the points can add up to. */
export const TOTALS = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12];
/** Where the line can stand; the last one lets no points raise an alert. */
export const LINES = [...TOTALS.slice(1), 13];
export const NONE = 13;

export interface State { line: number; intruders: number; decoy: boolean }
export const START: State = { line: 5, intruders: 5, decoy: false };

export interface Row { points: number; intruders: number; ordinary: number }
export interface Day {
  rows: Row[];
  /** Intruders seen at the decoy; they are taken out of the rows. */
  atDecoy: number;
  alerts: number;
  caught: number;
  innocent: number;
  hours: number;
  why: { cause: string; count: number }[];
}

const points = (digit: string): number => parseInt(digit, 16);

export function count(s: State): Day {
  const rows = TOTALS.map((p) => ({ points: p, intruders: 0, ordinary: 0 }));
  const row = new Map(rows.map((r) => [r.points, r]));
  const why = day.causes.map((cause) => ({ cause, count: 0 }));
  let atDecoy = 0;
  for (let i = 0; i < s.intruders; i++) {
    if (s.decoy && day.decoy[i] === "1") atDecoy++;
    else row.get(points(day.intruders[i]))!.intruders++;
  }
  for (let i = 0; i < SIGN_INS - s.intruders; i++) {
    const p = points(day.ordinary[i]);
    row.get(p)!.ordinary++;
    if (p >= s.line) why[Number(day.why[i])].count++;
  }
  const over = rows.filter((r) => r.points >= s.line);
  const caught = atDecoy + over.reduce((n, r) => n + r.intruders, 0);
  const innocent = over.reduce((n, r) => n + r.ordinary, 0);
  const alerts = caught + innocent;
  return { rows, atDecoy, alerts, caught, innocent, hours: (alerts * MINUTES) / 60, why: why.filter((w) => w.count).sort((a, b) => b.count - a.count) };
}

/** "5 5" is a line at 5 points and 5 intruders, "none 5 decoy" watches the decoy alone. */
export function parse(text: string): State | null {
  const [line, intruders, decoy] = text.split(" ");
  const s = { line: line === "none" ? NONE : Number(line), intruders: Number(intruders), decoy: decoy === "decoy" };
  return LINES.includes(s.line) && RARITY.includes(s.intruders) ? s : null;
}
