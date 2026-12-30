// Three amounts of cache writes as areas on one scale: an average tweet, a
// second of everybody's tweets, and one tweet from the largest account.
// Drawn twice, for a wide and a narrow column; the style shows one of them.

import { GOAL_SECONDS, LARGEST_ACCOUNT, SPECK, blocks } from "./model.ts";

const GAP = 3;
const n = (v: number): string => String(Math.round(v * 1000) / 1000);
const rect = (x: number, y: number, w: number, h: number, cls: string): string =>
  `<rect class="${cls}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"/>`;
const words = (x: number, y: number, bold: string, rest: string): string =>
  `<text x="${n(x)}" y="${n(y)}"><tspan class="ot-b">${bold}</tspan><tspan x="${n(x)}" dy="18">${rest}</tspan></text>`;

function draw(cls: string, width: number, cols: number): string {
  const side = (width - (cols - 1) * GAP) / cols;
  const step = side + GAP;
  const stacked = cols === 10;
  const speck = side * SPECK;
  const mid = side / 2;
  const x2 = stacked ? 0 : width * 0.46;
  const y2 = stacked ? side + 14 : 0;

  const parts = [
    `<circle cx="${n(mid)}" cy="${n(mid)}" r="${n(mid * 0.6)}"/>`,
    rect(mid - speck / 2, mid - speck / 2, speck, speck, "ot-soon ot-speck"),
    words(side + 12, mid - 5, "An average tweet", "75 writes, the speck in the ring"),
    rect(x2, y2, side, side, "ot-soon ot-second"),
    words(x2 + side + 12, y2 + mid - 5, "Everybody’s tweets for one second", "345,000 writes"),
  ];

  const head = y2 + side + 42;
  const top = head + 40;
  parts.push(`<text class="ot-b" x="0" y="${n(head)}">One tweet to 30 million followers</text>`);
  parts.push(`<text x="0" y="${n(top - 12)}">after 5 seconds: 1.7 million followers have it</text>`);
  parts.push(rect(0, top - 6, GOAL_SECONDS * step - GAP, 2, "ot-goal"));

  const all = blocks(LARGEST_ACCOUNT);
  all.forEach((part, i) => {
    const late = i >= GOAL_SECONDS;
    parts.push(rect((i % cols) * step, top + Math.floor(i / cols) * step, side * part, side, late ? "ot-late" : "ot-soon ot-block"));
  });
  const last = Math.floor((all.length - 1) / cols);
  parts.push(`<text class="ot-b" x="${n((all.length % cols) * step + 8)}" y="${n(top + last * step + mid + 5)}">87 seconds</text>`);

  const height = top + (last + 1) * step - GAP;
  return `<svg class="${cls}" viewBox="0 0 ${width} ${n(height)}" aria-hidden="true">${parts.join("")}</svg>`;
}

export const render = (): string => draw("ot-wide", 655, 15) + draw("ot-narrow", 354, 10);
