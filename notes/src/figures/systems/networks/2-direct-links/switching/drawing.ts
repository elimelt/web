// The LAN both figures draw: three switches in a line, S1 to S3, a host on each,
// and a spare cable that would join S1 to S3 and close a loop.

export const SWITCHES = [1, 2, 3] as const;
export type Sw = (typeof SWITCHES)[number];
/** A port: its switch and its number. 1 and 2 are for hosts, 3 and 4 hold cables. */
export type End = `${Sw}.${1 | 2 | 3 | 4}`;
export type Host = "A" | "B" | "C";
export const HOSTS: Host[] = ["A", "B", "C"];

export const CABLES: [End, End][] = [
  ["1.3", "2.3"],
  ["2.4", "3.3"],
  ["1.4", "3.4"],
];
export const SPARE = CABLES[2];

const FAR = new Map<End, End>(CABLES.flatMap(([a, b]) => [[a, b], [b, a]] as [End, End][]));
export const far = (e: End): End | undefined => FAR.get(e);
export const swOf = (e: End): Sw => Number(e[0]) as Sw;
export const portOf = (e: End): number => Number(e[2]);

type P = [number, number];

export const W = 360;
export const H = 336;
export const BOX: Record<Sw, { x: number; y: number }> = { 1: { x: 6, y: 188 }, 2: { x: 128, y: 62 }, 3: { x: 250, y: 188 } };
export const BOX_W = 104;
export const BOX_H = 78;

/** Where each port meets its box. */
export const AT: Record<End, P> = {
  "1.1": [32, 266],
  "1.2": [84, 266],
  "1.3": [58, 188],
  "1.4": [110, 227],
  "2.1": [154, 62],
  "2.2": [206, 62],
  "2.3": [128, 101],
  "2.4": [232, 101],
  "3.1": [276, 266],
  "3.2": [328, 266],
  "3.3": [302, 188],
  "3.4": [250, 227],
};
/** Where the number of each port is written. */
export const NUMBER: Record<End, P> = {
  "1.1": [23, 279],
  "1.2": [75, 279],
  "1.3": [44, 183],
  "1.4": [116, 221],
  "2.1": [145, 57],
  "2.2": [197, 57],
  "2.3": [120, 95],
  "2.4": [240, 95],
  "3.1": [267, 279],
  "3.2": [319, 279],
  "3.3": [320, 183],
  "3.4": [244, 221],
};
/** Where a host sits when it is plugged into a port. */
export const seat = (e: End): P => [AT[e][0], swOf(e) === 2 ? 24 : 304];

/** The point on a host's circle nearest its port. */
export const rim = (e: End): P => [seat(e)[0], seat(e)[1] + (swOf(e) === 2 ? 13 : -13)];

const n1 = (x: number): string => String(Math.round(x * 10) / 10);

/** A line from one point to another with an arrowhead past its middle, moved aside by `off`. */
export function arrow([x1, y1]: P, [x2, y2]: P, cls: string, off = 0): string {
  const d = Math.hypot(x2 - x1, y2 - y1);
  const [ux, uy] = [(x2 - x1) / d, (y2 - y1) / d];
  const [ox, oy] = [-uy * off, ux * off];
  const [mx, my] = [x1 + ux * d * 0.62 + ox, y1 + uy * d * 0.62 + oy];
  const tip = `M${n1(mx)} ${n1(my)}L${n1(mx - ux * 11 - uy * 6)} ${n1(my - uy * 11 + ux * 6)}L${n1(mx - ux * 11 + uy * 6)} ${n1(my - uy * 11 - ux * 6)}Z`;
  return `<g class="${cls}"><line x1="${n1(x1 + ox)}" y1="${n1(y1 + oy)}" x2="${n1(x2 + ox)}" y2="${n1(y2 + oy)}"/><path d="${tip}"/></g>`;
}

export const line = ([x1, y1]: P, [x2, y2]: P, cls: string): string => `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;

export function box(sw: Sw, rows: string[]): string {
  const { x, y } = BOX[sw];
  const text = rows.map((r, i) => `<text x="${x + 9}" y="${y + 34 + i * 16}">${r}</text>`).join("");
  return `<rect class="lan-box" x="${x}" y="${y}" width="${BOX_W}" height="${BOX_H}" rx="4"/><text class="lan-name" x="${x + 9}" y="${y + 17}">S${sw}</text>${text}`;
}

export function host(h: Host, at: End, below: string): string {
  const [x, y] = seat(at);
  return `<circle class="lan-host" cx="${x}" cy="${y}" r="13"/><text class="lan-letter" x="${x}" y="${y + 4.5}">${h}</text>${below ? `<text class="lan-got" x="${x + 17}" y="${y + 4.5}">${below}</text>` : ""}`;
}
