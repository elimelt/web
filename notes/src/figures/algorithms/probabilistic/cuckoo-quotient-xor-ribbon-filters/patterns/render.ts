import { CELLS, KEYS, rows, type Design } from "./model.ts";

const S = 4;
const PANELS: { design: Design; name: string; says: string }[] = [
  { design: "xor", name: "Xor", says: "three cells, one in each third" },
  { design: "fuse", name: "Binary fuse", says: "three cells in neighboring segments" },
  { design: "ribbon", name: "Ribbon", says: "about half the cells of a short run" },
];

export function render(): string {
  return PANELS.map(({ design, name, says }) => {
    const dots = rows(design)
      .flatMap((r, y) => r.map((c) => `M${c * S} ${y * S}h${S - 0.6}v${S - 0.6}h-${S - 0.6}z`))
      .join("");
    return `<figure><figcaption><b>${name}</b> ${says}</figcaption><svg viewBox="-1 -1 ${CELLS * S + 2} ${KEYS * S + 2}" role="img" aria-label="${name}: ${says}"><path d="${dots}"/></svg></figure>`;
  }).join("");
}
