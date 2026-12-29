// A still plot: bits per weight across, rise in perplexity up on a log scale.
// Rises under 0.1% are smaller than the test text can tell apart from none,
// and sit together on a line at the bottom.

export interface Point {
  bits: number;
  rise: number;
  label: string;
}

export interface Trade {
  pruned: Point[];
  rounded: Point[];
  both: Point[];
}

const W = 660;
const BOX = { left: 56, right: 646, top: 16, bottom: 330 };
const FLOOR = 0.1;
const TOP = 200;
const X = (bits: number) => BOX.left + ((bits - 1.5) / 14.5) * (BOX.right - BOX.left);
const SPLIT = BOX.bottom - 34; // where the log scale ends
const Y = (rise: number) => (rise < FLOOR ? BOX.bottom - 12 : SPLIT - (Math.log10(rise / FLOOR) / Math.log10(TOP / FLOOR)) * (SPLIT - BOX.top));
const r1 = (v: number) => Math.round(v * 10) / 10;

const mark = (kind: keyof Trade, p: Point): string => {
  const [x, y] = [r1(X(p.bits)), r1(Y(p.rise))];
  if (kind === "both") return `<path d="M${x} ${y - 6.5}l6.5 6.5l-6.5 6.5l-6.5-6.5z"/>`;
  if (kind === "rounded") return `<rect x="${x - 4.5}" y="${y - 4.5}" width="9" height="9"/>`;
  return `<circle cx="${x}" cy="${y}" r="5"/>`;
};

/** Where a point's label goes: text anchor, then the offset. */
const PLACE: Record<keyof Trade, [string, number, number]> = {
  pruned: ["start", 9, -5],
  rounded: ["end", -10, 14],
  both: ["start", 11, 5],
};

export function render(t: Trade): string {
  const family = (kind: keyof Trade) => {
    const points = [...t[kind]].sort((a, b) => a.bits - b.bits);
    if (!points.length) return "";
    const [anchor, dx, dy] = PLACE[kind];
    return [
      `<g class="pr-${kind}">`,
      `<path class="pr-line" d="M${points.map((p) => `${r1(X(p.bits))} ${r1(Y(p.rise))}`).join("L")}"/>`,
      ...points.map((p) => mark(kind, p)),
      ...points.map((p) => {
        const low = p.rise < FLOOR;
        return `<text x="${r1(X(p.bits) + (low ? 0 : dx))}" y="${r1(Y(p.rise) + (low ? -11 : dy))}" text-anchor="${low ? "middle" : anchor}">${p.label}</text>`;
      }),
      `</g>`,
    ].join("");
  };
  const name = (kind: string, x: number, y: number, words: string, anchor = "start") =>
    `<text class="pr-name pr-${kind}" x="${x}" y="${y}" text-anchor="${anchor}">${words}</text>`;
  return [
    `<svg viewBox="0 0 ${W} 378" role="img" aria-label="Rise in perplexity against bits per weight. At every size, the pruned model with 16-bit values is far worse than the rounded one.">`,
    `<rect class="pr-floor" x="${BOX.left}" y="${SPLIT}" width="${BOX.right - BOX.left}" height="${BOX.bottom - SPLIT}"/>`,
    ...[0.1, 1, 10, 100].map((v) => `<line class="pr-grid" x1="${BOX.left}" x2="${BOX.right}" y1="${r1(Y(v))}" y2="${r1(Y(v))}"/><text x="${BOX.left - 8}" y="${r1(Y(v) + 4)}" text-anchor="end">+${v}%</text>`),
    `<text x="${BOX.left - 8}" y="${BOX.bottom - 8}" text-anchor="end">none</text>`,
    ...[2, 4, 6, 8, 10, 12, 14, 16].map((b) => `<text x="${r1(X(b))}" y="${BOX.bottom + 18}" text-anchor="middle">${b}</text>`),
    `<text class="pr-axis" x="${(BOX.left + BOX.right) / 2}" y="${BOX.bottom + 40}" text-anchor="middle">bits per weight, positions and scales included</text>`,
    family("rounded"),
    family("pruned"),
    family("both"),
    name("pruned", 646, 92, "some removed, the rest at 16 bits", "end"),
    name("rounded", 226, 236, "all rounded"),
    t.both.length ? name("both", 210, 60, "remove some and round the rest") : "",
    `</svg>`,
  ].join("");
}
