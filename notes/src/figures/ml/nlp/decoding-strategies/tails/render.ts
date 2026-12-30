// Two next-token distributions of the story model on one scale, and how far
// into each of them top-k and top-p reach.

import data from "./tails.json" with { type: "json" };

const SHOWN = 32;

export function render(): string {
  const H = 100;
  const cut = (name: string, n: number) => `<p class="tl-cut"><i style="width:${((100 * n) / SHOWN).toFixed(2)}%"></i><span>${name} keeps ${n}</span></p>`;
  const panel = (d: (typeof data)[number]) => {
    const bars = d.p.map((p, i) => `<rect x="${i + 0.1}" y="${(H - H * p).toFixed(2)}" width="0.8" height="${Math.max(H * p, 0.6).toFixed(2)}"/>`).join("");
    return `<div class="tl-panel"><p class="tl-text">${d.text} <i>…</i></p>
<div class="tl-bars"><svg viewBox="0 0 ${SHOWN} ${H}" preserveAspectRatio="none" role="img" aria-label="The ${SHOWN} likeliest tokens after ${d.text}; the first has probability ${d.p[0]}">${bars}</svg><span class="tl-first" style="bottom:${Math.min(100 * d.p[0], 82).toFixed(0)}%">${d.pieces[0].trim()} ${d.p[0] > 0.99 ? (100 * d.p[0]).toFixed(1) : Math.round(100 * d.p[0])}%</span></div>
${cut("top-k 10", 10)}${cut("top-p 0.9", d.kept)}</div>`;
  };
  return `<div class="tl-panels">${data.map(panel).join("")}</div>`;
}
