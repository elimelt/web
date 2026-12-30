// Pages 24 and 3 side by side: the end of the conclusion points at a figure that
// a first pass leaves out. Lines stand where they stand in the paper.

import { PAGES, reads, type Line } from "../pages-read/model.ts";

const SHEET = { left: 40, top: 60, width: 528, height: 684 };
const APART = 720;

const path = (lines: Line[], name: string) =>
  `<path class="${name}" d="${lines.map((l) => `M${l.x0} ${l.y}H${l.x1}`).join("")}"/>`;

function sheet(page: number, dx: number): string {
  const by = (how: string) => PAGES[page - 1].filter((l) => reads("first", l) === how);
  return `<g transform="translate(${dx - SHEET.left} ${-SHEET.top})">
<rect class="sp-sheet" x="${SHEET.left}" y="${SHEET.top}" width="${SHEET.width}" height="${SHEET.height}" rx="6"/>
${path(by("skip"), "sp-skip")}${path(by("glance"), "sp-glance")}${path(by("read"), "sp-read")}</g>`;
}

export function render(): string {
  const from = PAGES[23].filter((l) => l.kind === "conclusion").at(-1)!;
  const figure = PAGES[2].filter((l) => l.kind === "figure 1");
  const box = {
    x: APART + Math.min(...figure.map((l) => l.x0)) - SHEET.left - 14,
    y: Math.min(...figure.map((l) => l.y)) - SHEET.top - 18,
    right: APART + Math.max(...figure.map((l) => l.x1)) - SHEET.left + 14,
    bottom: Math.max(...figure.map((l) => l.y)) - SHEET.top + 16,
  };
  const start = { x: from.x1 - SHEET.left + 12, y: from.y - SHEET.top };
  const end = { x: box.x - 6, y: (box.y + box.bottom) / 2 };
  return `<svg viewBox="-4 -4 ${APART + SHEET.width + 8} 750" role="img" aria-label="Page 24, where a first pass reads the conclusion, with an arrow from its last line to Figure 1 on page 3, where a first pass reads only one heading.">
${sheet(24, 0)}${sheet(3, APART)}
<rect class="sp-figure" x="${box.x}" y="${box.y}" width="${box.right - box.x}" height="${box.bottom - box.y}" rx="6"/>
<path class="sp-arrow" d="M${start.x} ${start.y}C${start.x + 180} ${start.y} ${end.x - 150} ${end.y} ${end.x} ${end.y}"/>
<path class="sp-head" d="M${end.x} ${end.y}l-22 -12v24z"/>
<text x="0" y="730">page 24</text><text x="${APART}" y="730">page 3</text>
</svg>`;
}
