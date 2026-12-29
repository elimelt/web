// Markup for the memory drawing. A full line is one copy of the model in 16
// bits, so a trained copy (16 bytes a weight) is eight lines and a frozen one
// is one. Area is memory, on the same scale in every state.

import { START, copies, full16, total, type Copy, type Setup } from "./model.ts";

export const gb = (n: number): string => `${n >= 100 ? n.toFixed(0) : n >= 1 ? n.toFixed(1) : n.toFixed(2)} GB`;

const bar = (kind: string, what: string, size: number): string => {
  const lines = Math.max(1, Math.round(size / full16));
  const wide = size > full16 / 2;
  const width = Math.min(100, (size / full16 / lines) * 100).toFixed(2);
  return `<div class="tm-line"><i class="tm-${kind}" style="width:${width}%;--lines:${lines}">${wide ? `${what}, ${gb(size)}` : ""}</i>${wide ? "" : `<span>${what}, ${gb(size)}</span>`}</div>`;
};

function bars(c: Copy): string {
  if (!c.parts.length) return `<p class="tm-none">${c.none}</p>`;
  const size = c.parts.reduce((n, p) => n + p.gb, 0);
  // An adapter's three pieces are too thin to tell apart.
  if (c.parts.length > 1 && size < 1) return bar("trained", "adapter, gradients and Adam’s state", size);
  return c.parts.map((p) => bar(p.kind, p.what, p.gb)).join("");
}

export const copiesHtml = (s: Setup): string =>
  copies(s)
    .map((c) => `<div class="tm-copy${c.parts.length ? "" : " tm-gone"}"><div class="tm-name"><b>${c.name}</b> <span>${c.job}</span></div><div class="tm-bars">${bars(c)}</div></div>`)
    .join("");

export const totalHtml = (s: Setup): string => `<b>${gb(total(s))}</b> before activations`;

const box = (name: string, text: string): string => `<label><input type="checkbox" name="${name}" disabled> ${text}</label>`;

export function render(): string {
  return `<div class="tm-top"><p class="tm-total" data-part="total" aria-live="polite">${totalHtml(START)}</p>
<div class="tm-switches">${box("dpo", "DPO instead of PPO")}${box("four", "frozen weights in 4 bits")}${box("adapters", "train adapters only")}</div></div>
<div data-part="copies">${copiesHtml(START)}</div>
<p class="tm-key"><i class="tm-frozen"></i> frozen <i class="tm-trained"></i> trained. A full line is ${full16.toFixed(0)} GB, so five of them fill an 80 GB GPU. Activations are missing here. They depend on the batch and come on top.</p>`;
}
