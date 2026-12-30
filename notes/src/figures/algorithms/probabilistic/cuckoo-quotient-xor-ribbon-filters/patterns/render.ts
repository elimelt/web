import { CELLS, KEYS, SEGMENT, load, rows, type Design } from "./model.ts";

const S = 4;
const GAP = 14;
const TALL = 44;
const PANELS: { design: Design; name: string; says: string }[] = [
  { design: "xor", name: "Xor", says: "three cells, one in each third" },
  { design: "fuse", name: "Binary fuse", says: "three cells in neighboring segments" },
  { design: "ribbon", name: "Ribbon", says: "about half the cells of a short run" },
];
/** Only the two that are peeled need their cells counted. */
const COUNTED: Design[] = ["xor", "fuse"];
const most = Math.max(...COUNTED.flatMap(load));

/** On a phone the panels stand one above the other, each with every second key. */
function panel({ design, name, says }: (typeof PANELS)[number], every: number): string {
  const drawn = rows(design).filter((_, y) => y % every === 0);
  const counted = COUNTED.includes(design);
  const foot = (KEYS / every) * S;
  const base = foot + GAP + TALL;
  const dots = drawn
    .flatMap((r, y) => r.map((c) => `M${c * S} ${y * S}h${S - 0.6}v${S - 0.6}h-${S - 0.6}z`))
    .join("");
  const bars = (counted ? load(design) : [])
    .map((n, i) => `M${i * SEGMENT * S} ${base}v-${((n / most) * TALL).toFixed(1)}h${SEGMENT * S - 1.5}V${base}z`)
    .join("");
  const height = every === 1 || counted ? base : foot;
  return `<svg class="${every === 1 ? "fp-wide" : "fp-narrow"}" viewBox="-1 -1 ${CELLS * S + 2} ${height + 2}" role="img" aria-label="${name}: ${says}"><path d="${dots}"/>${bars && `<path class="fp-bars" d="${bars}"/>`}</svg>`;
}

export function render(): string {
  return PANELS.map((p) => `<figure><figcaption><b>${p.name}</b> ${p.says}</figcaption>${panel(p, 1)}${panel(p, 2)}</figure>`).join("");
}
