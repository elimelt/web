// Bits per key beyond one per halving, drawn twice: for a wide and for a narrow column.

import { bloom, crossing, cuckoo, fuse, lg, quotient, ribbon, xor } from "./model.ts";

const FROM = lg(10);
const TO = lg(1e6);
const TOP = 9;
const LINES = [
  { name: "Bloom", kind: "bloom", bits: bloom },
  { name: "quotient", kind: "own", bits: quotient },
  { name: "xor", kind: "shared", bits: xor },
  { name: "cuckoo", kind: "own", bits: cuckoo },
  { name: "binary fuse", kind: "shared", bits: fuse },
  { name: "ribbon", kind: "shared", bits: ribbon },
];

/** These two lines end close together. */
const NUDGE: Record<string, number> = { xor: -3, cuckoo: 3 };

function plot(size: string, w: number, h: number, right: number): string {
  const left = 22;
  const bottom = 46;
  const top = 12;
  const x = (halvings: number) => left + ((halvings - FROM) / (TO - FROM)) * (w - left - right);
  const y = (extra: number) => h - bottom - (extra / TOP) * (h - bottom - top);
  const grid = [0, 2, 4, 6, 8].map((v) => `<path class="fp-grid" d="M${left} ${y(v).toFixed(1)}H${w - right}"/><text class="fp-tick" x="${left - 7}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`).join("");
  const rates = ["10%", "1%", "0.1%", "0.01%", "0.001%", "0.0001%"]
    .map((t, i) => (size === "narrow" && i % 2 ? "" : `<text class="fp-tick" x="${x(FROM + i * lg(10)).toFixed(1)}" y="${h - bottom + 19}" text-anchor="middle">${t}</text>`))
    .join("");
  const lines = LINES.map(({ name, kind, bits }) => {
    const d = Array.from({ length: 101 }, (_, i) => FROM + ((TO - FROM) * i) / 100).map((t, i) => `${i ? "L" : "M"}${x(t).toFixed(1)} ${y(bits(t) - t).toFixed(1)}`).join("");
    return `<path class="fp-line fp-${kind}" d="${d}"/><text class="fp-name" x="${w - right + 7}" y="${(y(bits(TO) - TO) + 4.5 + (NUDGE[name] ?? 0)).toFixed(1)}">${name}</text>`;
  }).join("");
  const c = crossing(cuckoo, bloom);
  const cx = x(c);
  const cy = y(cuckoo(c) - c);
  return `<svg class="fp-${size}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Extra bits per key against error rate, for six filters. At 10%, Bloom is the lowest of the three that take new keys. It rises fastest and crosses cuckoo at 0.42%.">${grid}${rates}<text class="fp-tick" x="${(left + w - right) / 2}" y="${h - 6}" text-anchor="middle">false positive rate</text>${lines}<circle class="fp-cross" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5"/><text class="fp-note" x="${(cx + 5).toFixed(1)}" y="${(cy + 22).toFixed(1)}">0.42%</text></svg>`;
}

export function render(): string {
  return `<p class="fp-title">Bits per key above the minimum of log₂(1/ε), with cuckoo 95% and quotient 90% full</p>${plot("wide", 656, 360, 86)}${plot("narrow", 350, 330, 86)}
<p class="fp-key"><span><i class="fp-shared"></i>keys share cells, fixed set</span> <span><i class="fp-own"></i>each key has a slot, can be deleted</span> <span><i class="fp-bloom"></i>Bloom</span></p>`;
}
