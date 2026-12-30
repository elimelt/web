import { ADDRESS, BITS, boxes, paint, walk } from "./model.ts";

const [LEFT, CELL, TOP, ROW, HIGH] = [44, 32, 30, 32, 25];
const LINE = TOP + ROW * (BITS + 1) + 26;

export function render(): string {
  const path = walk(ADDRESS);
  const last = path.filter((b) => b.route).at(-1)!;
  const on = (b: { start: number; len: number }) => path.some((p) => p.start === b.start && p.len === b.len);
  const x = (a: number) => LEFT + a * CELL;
  const rows = Array.from({ length: BITS + 1 }, (_, r) => `<text class="tl-soft" x="0" y="${TOP + r * ROW + 18}">/${r}</text>`).join("");
  const drawn = boxes().sort((a, b) => Number(on(a)) - Number(on(b))).map((b) => {
    const cls = `${b.route ? "tl-route" : "tl-box"}${on(b) ? " tl-on" : ""}${b.start === last.start && b.len === last.len ? " tl-win" : ""}`;
    const y = TOP + b.len * ROW;
    return `<rect class="${cls}" x="${x(b.start) + 1}" y="${y}" width="${2 ** (BITS - b.len) * CELL - 2}" height="${HIGH}"/>${b.route ? `<text class="tl-name${cls.endsWith("win") ? " tl-inv" : ""}" x="${x(b.start) + 9}" y="${y + 18}">${b.route}</text>` : ""}`;
  }).join("");
  const line = paint().map((name, a) => {
    const win = a === ADDRESS;
    return `<rect class="tl-route${win ? " tl-on tl-win" : ""}" x="${x(a)}" y="${LINE}" width="${CELL}" height="${HIGH}"/><text class="tl-name tl-mid${win ? " tl-inv" : ""}" x="${x(a) + CELL / 2}" y="${LINE + 18}">${name}</text>`;
  }).join("");
  const mark = x(ADDRESS) + CELL / 2;
  return `<svg viewBox="0 0 ${LEFT + 16 * CELL + 2} ${LINE + HIGH + 6}" role="img" aria-label="Rows of boxes, each row half as wide as the one above. The lookup of address 5 passes route A on the whole line, B on its left half, an empty box, and stops at C. The lookup table below reads B B B B C C B B A A A A D A A A.">
<text class="tl-win-text tl-mid" x="${mark}" y="15">address ${ADDRESS}</text>
<path class="tl-mark" d="M${mark} 21V${LINE}"/>
${rows}${drawn}
<text class="tl-soft" x="${mark + 12}" y="${LINE - 8}">The same routes as a lookup table</text>
${line}</svg>`;
}
