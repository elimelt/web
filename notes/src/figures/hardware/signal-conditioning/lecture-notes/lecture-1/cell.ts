// A cylindrical cell from the side, standing on y, filled from the bottom.
import { CELL, MM } from "./model.ts";

export const WIDE = CELL.mm[0] * MM;
export const TALL = CELL.mm[1] * MM;
export interface Layer { share: number; color: string }

const n = (x: number): string => x.toFixed(1);

export function cell(x: number, y: number, layers: Layer[], id: string): string {
  const top = y - TALL;
  const can = `x="${n(x + 1)}" y="${n(top + 3)}" width="${n(WIDE - 2)}" height="${n(TALL - 3)}" rx="4"`;
  const full = layers.reduce((s, l) => s + l.share, 0);
  let floor = y;
  const fill = layers
    .map((l) => {
      const h = l.share * (TALL - 3);
      floor -= h;
      return `<rect data-layer x="${n(x + 1)}" y="${n(floor)}" width="${n(WIDE - 2)}" height="${n(h)}" stroke="none" style="fill:${l.color}"/>`;
    })
    .join("");
  const part = full < 0.999;
  return `<g data-cell><clipPath id="${id}"><rect ${can}/></clipPath><g clip-path="url(#${id})">${fill}</g><rect ${can} stroke-width="1.3" style="stroke:var(--ink-2)"${part ? ' stroke-dasharray="3 3"' : ""}/><path d="M${n(x + WIDE / 2 - 6)} ${n(top + 3)}v-2.4h12v2.4" stroke-width="1.3" style="stroke:var(--ink-2)"/></g>`;
}
