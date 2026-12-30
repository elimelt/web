// A still plot: bits per weight across, rise in perplexity up, both on log scales.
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
const BOX = { left: 84, right: 646, top: 16, bottom: 330 };
const FLOOR = 0.1;
const TOP = 300;
const X = (bits: number) => BOX.left + (Math.log2(bits / 2) / 3) * (BOX.right - BOX.left);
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
  pruned: ["start", 8, -7],
  rounded: ["end", -10, 14],
  both: ["start", 11, 8],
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
        if (p.label === "20%") return ""; // no room between its neighbours
        if (p.label === "75%") return `<text x="${r1(X(p.bits) - 8)}" y="${r1(Y(p.rise) + 25)}" text-anchor="middle">75%</text>`; // clear of both lines
        const low = p.rise < FLOOR || p.label === "INT2"; // nothing to its left but the axis
        const side = low && p.label !== "INT2"; // clear of the line that comes down from the left
        return `<text x="${r1(X(p.bits) + (side ? (p.bits > 15 ? 14 : 2) : low ? 0 : dx))}" y="${r1(Y(p.rise) + (low ? -11 : dy))}" text-anchor="${side ? (p.bits > 15 ? "end" : "start") : low ? "middle" : anchor}">${p.label}${(kind === "pruned" && p === points[0]) || (kind === "both" && p === points[points.length - 1]) ? " gone" : ""}</text>`;
      }),
      `</g>`,
    ].join("");
  };
  const name = (kind: string, x: number, y: number, words: string[]) =>
    `<text class="pr-name pr-${kind}">${words.map((w, i) => `<tspan x="${x}" y="${y + 21 * i}">${w}</tspan>`).join("")}</text>`;
  return [
    `<svg viewBox="0 0 ${W} 378" role="img" aria-label="Rise in perplexity against bits per weight. At the same size, perplexity rises far more when weights are pruned and the rest kept at 16 bits than when all are rounded. With pruning and 4-bit rounding combined, it rises more than with rounding alone at 3.25 bits and less at 2.25.">`,
    `<rect class="pr-floor" x="${BOX.left}" y="${SPLIT}" width="${BOX.right - BOX.left}" height="${BOX.bottom - SPLIT}"/>`,
    ...[0.1, 1, 10, 100].map((v) => `<line class="pr-grid" x1="${BOX.left}" x2="${BOX.right}" y1="${r1(Y(v))}" y2="${r1(Y(v))}"/><text x="${BOX.left - 8}" y="${r1(Y(v) + 4)}" text-anchor="end">+${v}%</text>`),
    `<text x="${BOX.left - 8}" y="${BOX.bottom - 8}" text-anchor="end">less</text>`,
    ...[2, 4, 8, 16].map((b) => `<text x="${r1(X(b))}" y="${BOX.bottom + 18}" text-anchor="middle">${b}</text>`),
    `<text class="pr-axis" x="${(BOX.left + BOX.right) / 2}" y="${BOX.bottom + 40}" text-anchor="middle">bits per weight, positions and scales included</text>`,
    family("rounded"),
    family("pruned"),
    family("both"),
    name("pruned", 474, 62, ["some removed,", "the rest at 16 bits"]),
    name("both", 318, 180, ["some removed,", "the rest at 4 bits"]),
    name("rounded", 376, 246, ["all rounded"]),
    `</svg>`,
  ].join("");
}
