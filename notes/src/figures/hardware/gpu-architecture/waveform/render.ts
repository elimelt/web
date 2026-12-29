// The waveform as SVG: a row for every part of the machine, a column for every
// cycle. Drawn twice, for wide pages and for phones, and CSS shows one.

import { WARPS, simulate, spacing } from "./model.ts";
import type { Cycle } from "./model.ts";

interface Size { cycles: number; cell: number; row: number; label: number; gap: number; names: string[] }

const WIDE: Size = {
  cycles: 24, cell: 32, row: 25, label: 152, gap: 9,
  names: ["issue", "latch", "bank 0 reads", "", "bank 1 reads", "", "operands", "execute 1", "execute 2", "execute 3", "execute 4, write"],
};
const NARROW: Size = {
  cycles: 16, cell: 17, row: 21, label: 70, gap: 7,
  names: ["issue", "latch", "bank 0", "", "bank 1", "", "operands", "exec 1", "exec 2", "exec 3", "exec 4, write"],
};

interface Block { row: number; from: number; to: number; warp: number; text: string; late: boolean }

/** A warp that stays in a part becomes one long block; a second read is late. */
function blocks(cycles: Cycle[]): Block[] {
  const out: Block[] = [];
  cycles.forEach((c, t) => {
    const before = cycles[t - 1];
    const put = (row: number, warp: number | null, text = String(warp), late = false) => {
      if (warp !== null) out.push({ row, from: t, to: t + 1, warp, text, late });
    };
    put(0, c.issue);
    if (c.latch !== null && before?.latch === c.latch) {
      const block = out.findLast((b) => b.row === 1)!;
      block.to = t + 1;
    } else put(1, c.latch);
    c.ports.forEach((p, i) => {
      if (!p) return;
      put(2 + i, p.warp, `R${p.reg}`, before?.ports.some((q) => q?.warp === p.warp) ?? false);
    });
    put(6, c.operands);
    c.exec.forEach((w, i) => put(7 + i, w));
  });
  return out;
}

function svg(size: Size, b: number, warps: number, name: string): string {
  const { cycles, cell, row, label, gap, names } = size;
  const y = (r: number) => 20 + r * row + (r >= 2 ? gap : 0) + (r >= 6 ? gap : 0);
  const x = (t: number) => label + t * cell;
  const rows = names.length;
  const width = x(cycles);
  const height = y(rows - 1) + row + 2;
  const parts: string[] = [];
  names.forEach((text, r) => {
    const mid = y(r) + row / 2;
    parts.push(`<path class="wf-idle" d="M${x(0)} ${mid}H${width}"/>`);
    // One name for the two ports of a bank, between their rows.
    if (text) parts.push(`<text class="wf-name" x="0" y="${mid + (r === 2 || r === 4 ? row / 2 : 0)}">${text}</text>`);
  });
  for (let t = 0; t < cycles; t += 4) parts.push(`<text class="wf-time" x="${x(t) + cell / 2}" y="9">${t}</text>`);
  for (const k of blocks(simulate(b, warps, cycles))) {
    const kind = k.late ? "wf-late" : k.warp === 0 ? "wf-first" : "wf-other";
    const w = (k.to - k.from) * cell - 1.5;
    parts.push(
      `<g class="${kind}${k.warp === 0 ? " wf-zero" : ""}"><rect x="${x(k.from) + 0.75}" y="${y(k.row) + 1.5}" width="${w}" height="${row - 3}" rx="2.5"/>` +
        `<text x="${x(k.from) + 0.75 + w / 2}" y="${y(k.row) + row / 2}">${k.text}</text></g>`,
    );
  }
  return `<svg class="${name}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${describe(b, warps)}">${parts.join("")}</svg>`;
}

const describe = (b: number, warps: number): string =>
  `What each part of the machine does in its first cycles with ${warps} ${warps === 1 ? "warp" : "warps"} running IMAD R3, R1, R${b}, R3: ${words(b, warps)}.`;

export function words(b: number, warps: number): string {
  const s = spacing(b, warps);
  return s === 1 ? "an instruction starts every cycle" : `an instruction starts every ${String(+s.toFixed(2))} cycles`;
}

export const draw = (b: number, warps: number): string => svg(WIDE, b, warps, "wf-wide") + svg(NARROW, b, warps, "wf-narrow");

export const result = (b: number, warps: number): string => {
  const w = words(b, warps);
  return w[0].toUpperCase() + w.slice(1).replace(/every .*/, (m) => `<b>${m}</b>`);
};

const choice = (name: string, value: number, text: string, on: boolean): string =>
  `<label><input type="radio" name="${name}" value="${value}"${on ? " checked" : ""} disabled><span>${text}</span></label>`;

/** id keeps the choices of two figures on one page apart. */
export function render(b = 2, warps = 8, id = "wave"): string {
  const regs = Array.from({ length: 8 }, (_, r) => choice(`${id}-b`, r, `R${r}`, r === b)).join("");
  const counts = WARPS.map((w) => choice(`${id}-w`, w, String(w), w === warps)).join("");
  return (
    `<div class="wf-controls">` +
    `<div role="radiogroup" aria-label="Middle source register"><code class="wf-op">IMAD R3, R1,<span class="wf-now"> <span data-part="now">R${b}</span>, R3</span></code><span class="wf-set">${regs}</span><code class="wf-op wf-op-end">, R3</code></div>` +
    `<div role="radiogroup" aria-label="Warps"><span class="wf-set">${counts}</span><span class="wf-unit">warps</span></div>` +
    `</div>` +
    `<div data-part="drawing">${draw(b, warps)}</div>` +
    `<p class="wf-foot"><span class="wf-result" data-part="result" aria-live="polite">${result(b, warps)}</span>` +
    `<span class="wf-key">Simulated Verilog.<i class="wf-k-first"></i>warp 0<i class="wf-k-other"></i>the others, by number<i class="wf-k-late"></i>a second read</span></p>`
  );
}
