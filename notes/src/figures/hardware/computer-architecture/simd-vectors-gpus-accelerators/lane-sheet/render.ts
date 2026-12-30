// Markup of the lane sheets: the elements on top, and under them one sheet per
// machine with a row per instruction and a square per lane. A filled square
// is a lane whose answer is kept, an outline one that sat through the row, a
// dot a lane past the last element. Blue and + is the add, purple and - the
// subtract. Squares are 10 units in every sheet, so all are on one scale.

import { MACHINES, MAX_N, sheet, totals, type Block, type Machine, type State } from "./model.ts";

const U = 10;
/** Units between two groups of elements. */
const GAP = 4;

const GROUPS: { name: string; note: string; ids: string[] }[] = [
  { name: "x86", note: "the instruction fixes the width", ids: ["avx2", "avx512"] },
  { name: "NVIDIA GPU", note: "one thread per element", ids: ["warp32"] },
  { name: "RISC-V V", note: "one program, two chips", ids: ["rvv128", "rvv512"] },
];
const LABEL: Record<string, [string, string]> = {
  avx2: ["AVX2", "8 lanes"],
  avx512: ["AVX-512", "16 lanes"],
  rvv128: ["128-bit", "4 lanes"],
  rvv512: ["512-bit", "16 lanes"],
  warp32: ["Warps", "32 threads each"],
};
const machine = (id: string): Machine => MACHINES.find((m) => m.id === id)!;

function drawing(m: Machine, blocks: Block[], mark: number): string {
  let y = 0;
  const rows: string[] = [];
  for (const block of blocks) {
    for (const row of block) {
      const op = row.op === "+" ? "add" : "sub";
      row.slots.forEach((s, l) => {
        const x = l * U;
        if (s.state === "off") rows.push(`<circle class="ls-off" cx="${x + 5}" cy="${y + 5}" r="0.9"/>`);
        else {
          const kept = s.state === "used";
          rows.push(`<rect class="ls-${op}${kept ? "" : " ls-empty"}${s.i === mark ? " ls-mark" : ""}" x="${x + (kept ? 0.7 : 1.2)}" y="${y + (kept ? 0.7 : 1.2)}" width="${kept ? 8.6 : 7.6}" height="${kept ? 8.6 : 7.6}" rx="1.2"/>`);
          if (kept) rows.push(`<path class="ls-glyph" d="M${x + 2.8} ${y + 5}h4.4${op === "add" ? `M${x + 5} ${y + 2.8}v4.4` : ""}"/>`);
        }
      });
      y += U;
    }
    y += GAP;
  }
  const h = Math.max(U, y - GAP);
  const t = totals(blocks);
  return `<svg viewBox="0 0 ${m.lanes * U} ${h}" style="--w:${m.lanes};--h:${h / U}" role="img" aria-label="${LABEL[m.id].join(", ")}: ${t.rows} instructions, ${t.used} of ${t.slots} slots used">${rows.join("")}</svg>`;
}

export function sheets(s: State, mark = -1): string {
  const [x86, gpu, rvv] = GROUPS.map((g) => {
    const cols = g.ids.map((id) => {
      const m = machine(id);
      const blocks = sheet(m, s);
      const t = totals(blocks);
      return `<div class="ls-sheet"><p class="ls-name"><b>${LABEL[id][0]}</b> ${LABEL[id][1]}</p>
<p class="ls-count"><b>${t.rows}</b> ${t.rows === 1 ? "instruction" : "instructions"}<br><b>${t.used}</b> of ${t.slots} slots</p>${drawing(m, blocks, mark)}</div>`;
    });
    return `<div class="ls-group"><p class="ls-group-name">${g.name}<span>${g.note}</span></p><div class="ls-pair">${cols.join("")}</div></div>`;
  });
  // Two short sheets on the left, the tall one on the right.
  return `<div class="ls-left">${x86}${gpu}</div>${rvv}`;
}

/** How element i looks on the strip: class, sign and spoken label. */
export function cell(s: State, i: number): { cls: string; sign: string; label: string; off: boolean } {
  if (i >= s.n) return { cls: "ls-gone", sign: "", label: `Element ${i} is not used`, off: true };
  return s.minus.has(i)
    ? { cls: "ls-minus", sign: "−", label: `Element ${i} subtracts`, off: false }
    : { cls: "ls-plus", sign: "+", label: `Element ${i} adds`, off: false };
}

function strip(s: State): string {
  return Array.from({ length: MAX_N }, (_, i) => {
    const c = cell(s, i);
    return `<button type="button" value="${i}" class="${c.cls}" tabindex="${i ? -1 : 0}" aria-label="${c.label}" disabled>${c.sign}</button>`;
  }).join("");
}

export function render(s: State): string {
  return `<div class="ls-top"><div class="ls-strip" data-part="strip" role="group" aria-label="Operation of each element. Arrow keys move, space changes.">${strip(s)}</div>
<div class="ls-controls"><label>Elements <input type="range" name="n" min="1" max="${MAX_N}" value="${s.n}" disabled> <output data-part="n-out">${s.n}</output></label>
<label><input type="checkbox" name="test"${s.test ? " checked" : ""} disabled> Vector code tests its mask</label></div></div>
<div class="ls-sheets" data-part="sheets">${sheets(s)}</div>
<p class="ls-key"><span><i class="ls-k-add">+</i><i class="ls-k-sub">−</i> result kept</span> <span><i class="ls-k-empty ls-k-ea"></i><i class="ls-k-empty ls-k-es"></i> lane occupied, result discarded</span> <span><i class="ls-k-off">·</i> no element</span></p>`;
}
