import { CELLS, KEYS, SEGMENT, load, rows, type Design } from "./model.ts";

const S = 4;
const GAP = 14;
const TALL = 44;
const PANELS: { design: Design; name: string; says: string }[] = [
  { design: "xor", name: "Xor", says: "three cells, one in each third" },
  { design: "fuse", name: "Binary fuse", says: "three cells in neighboring segments" },
  { design: "ribbon", name: "Ribbon", says: "about half the cells of a short run" },
];
/** Only the two that cross out need their cells counted. */
const COUNTED: Design[] = ["xor", "fuse"];
const most = Math.max(...COUNTED.flatMap(load));

export function render(): string {
  const base = KEYS * S + GAP + TALL;
  return PANELS.map(({ design, name, says }) => {
    const dots = rows(design)
      .flatMap((r, y) => r.map((c) => `M${c * S} ${y * S}h${S - 0.6}v${S - 0.6}h-${S - 0.6}z`))
      .join("");
    const bars = (COUNTED.includes(design) ? load(design) : [])
      .map((n, i) => `M${i * SEGMENT * S} ${base}v-${((n / most) * TALL).toFixed(1)}h${SEGMENT * S - 1.5}V${base}z`)
      .join("");
    return `<figure><figcaption><b>${name}</b> ${says}</figcaption><svg viewBox="-1 -1 ${CELLS * S + 2} ${base + 2}" role="img" aria-label="${name}: ${says}"><path d="${dots}"/>${bars && `<path class="fp-bars" d="${bars}"/>`}</svg></figure>`;
  }).join("");
}
