import { DEPTH, MOST, QUARTERS, fit } from "./model.ts";

/** One quarter: how many warps, and how many rows each uses and is given. */
export const slabs = (regs: number) => {
  const { warps, given } = fit(regs);
  return { count: warps / QUARTERS, given, regs };
};

const pct = (rows: number) => `${+((rows / DEPTH) * 100).toFixed(4)}%`;

export function draw(regs: number): string {
  const { count, given } = slabs(regs);
  const slab = `<i style="height:${pct(given)}"><b style="height:${pct((regs * DEPTH) / given)}"></b></i>`;
  const first = slab.replace("<i ", '<i class="rf-first" ');
  return Array.from({ length: QUARTERS }, (_, q) => `<div class="rf-quarter">${(q === 0 ? first : slab) + slab.repeat(count - 1)}</div>`).join("");
}

export function result(regs: number): string {
  const { warps, given } = fit(regs);
  const lost = given === regs ? "" : `, each given ${given} per thread`;
  return `<b>${warps} warps</b> fit${lost}`;
}

/** What the rest of the file is doing. */
export function rest(regs: number): string {
  const { count } = slabs(regs);
  const share = (1 - (count * regs) / DEPTH) * 100;
  const idle = share > 0 && share < 1 ? "under 1" : Math.round(share);
  return `${count === 16 ? "every slot taken" : `${64 - count * QUARTERS} slots empty`}, ${idle}% of the registers unused`;
}

export function render(regs = 32): string {
  return (
    `<div class="rf-top"><label for="rf-regs">Registers per thread</label><output data-part="regs">${regs}</output></div>` +
    `<div class="rf-slide"><button type="button" data-part="less" aria-label="One register fewer" disabled>−</button>` +
    `<input id="rf-regs" data-part="slider" type="range" min="1" max="${MOST}" value="${regs}" disabled>` +
    `<button type="button" data-part="more" aria-label="One register more" disabled>+</button></div>` +
    `<div class="rf-file" data-part="file" role="img" aria-label="The register file of one SM in four quarters, filled by warps">${draw(regs)}</div>` +
    `<p class="rf-foot"><span data-part="result" aria-live="polite">${result(regs)}</span><span class="rf-rest" data-part="rest">${rest(regs)}</span></p>` +
    `<p class="rf-key"><span><i class="rf-k-used"></i>one warp’s registers</span><span><i class="rf-k-lost"></i>given to it but not used</span><span><i class="rf-k-free"></i>free</span>Each quarter is 32 lanes wide and 512 registers deep.</p>`
  );
}
