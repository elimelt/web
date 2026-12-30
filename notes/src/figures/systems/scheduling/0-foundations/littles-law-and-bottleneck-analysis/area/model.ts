// Requests as strips of whole milliseconds, and their total time inside a
// window added up by rows and by columns.

export interface Request { name: string; start: number; stay: number }

export const WINDOW = 20; // ms, length of the window
export const END = 24; // ms drawn: a request may still be inside when the window ends

export const REQUESTS: Request[] = [
  { name: "A", start: 0, stay: 4 },
  { name: "B", start: 2, stay: 3 },
  { name: "C", start: 3, stay: 8 },
  { name: "D", start: 7, stay: 2 },
  { name: "E", start: 9, stay: 5 },
  { name: "F", start: 10, stay: 6 },
  { name: "G", start: 13, stay: 3 },
  { name: "H", start: 14, stay: 5 },
];

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Moves a request, or its end, and keeps it on the drawing and arriving inside the window. */
export function place(r: Request, start: number, stay: number): Request {
  const s = clamp(Math.round(start), 0, WINDOW - 1);
  if (stay !== r.stay) return { ...r, stay: clamp(Math.round(stay), 1, END - r.start) };
  return { ...r, start: Math.min(s, END - r.stay) };
}

/** Level of each square when it falls: how many earlier rows are inside at that millisecond. */
export function levels(rs: Request[]): number[][] {
  const height = new Array<number>(END).fill(0);
  return rs.map((r) => Array.from({ length: r.stay }, (_, k) => height[r.start + k]++));
}

export const inside = (rs: Request[], t: number): number => rs.filter((r) => t >= r.start && t < r.start + r.stay).length;

export interface Sums {
  rows: number; // request-ms, adding every stay
  columns: number; // request-ms, adding the number inside at each ms of the window
  after: number; // request-ms past the window's end
  stay: number; // mean stay, ms
  mean: number; // mean number inside during the window
  peak: number;
}

export function sums(rs: Request[]): Sums {
  const rows = rs.reduce((a, r) => a + r.stay, 0);
  const counts = Array.from({ length: END }, (_, t) => inside(rs, t));
  const columns = counts.slice(0, WINDOW).reduce((a, c) => a + c, 0);
  const after = counts.slice(WINDOW).reduce((a, c) => a + c, 0);
  return { rows, columns, after, stay: rows / rs.length, mean: columns / WINDOW, peak: Math.max(...counts.slice(0, WINDOW)) };
}

/** States a phrase in the text can ask for. */
export const STATES: Record<string, { rs: Request[]; down: boolean }> = {
  fall: { rs: REQUESTS, down: true },
  burst: { rs: REQUESTS.map((r) => ({ ...r, start: 6 })), down: true },
  late: { rs: REQUESTS.map((r) => (r.name === "H" ? { ...r, start: 18 } : r)), down: true },
};
