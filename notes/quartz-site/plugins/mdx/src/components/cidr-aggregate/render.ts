// Markup for the CIDR aggregation figure. The build renders the example
// assignment and the routes computed from it by the same model the browser
// runs, with the controls disabled; the client redraws the grid and the
// route lists from these functions after every change.

import { esc } from "../../shared/format";
import { analyze, CELLS, CUSTOMERS, example, NONE, size, text, type Result } from "./model";

export interface State {
  labels: number[];
  multihomed: boolean[];
  /** Customer index being painted, or NONE to unassign. */
  brush: number;
  /** The grid cell that holds the tab stop. */
  focus: number;
}

export const initialState = (): State => ({ ...example(), brush: 3, focus: 0 });

export const CELL = 40;
export const GAP = 2;
export const SIDE = 8 * (CELL + GAP) + GAP;
const at = (i: number) => GAP + i * (CELL + GAP);

const name = (c: number) => (c === NONE ? "unassigned" : `customer ${CUSTOMERS[c]}`);

export function cellLabel(s: State, i: number): string {
  return `198.18.${i}.0/24, ${name(s.labels[i])}`;
}

export function grid(s: State, r: Result): string {
  const out: string[] = [
    `<svg class="cidr-aggregate-svg" viewBox="0 0 ${SIDE} ${SIDE}" role="grid" aria-label="The provider's /18 as 64 /24 blocks, 198.18.0.0 to 198.18.63.0, eight per row">`,
  ];
  for (let row = 0; row < 8; row++) {
    out.push(`<g role="row">`);
    for (let col = 0; col < 8; col++) {
      const i = row * 8 + col;
      const l = s.labels[i];
      const cls = l === NONE ? "cidr-aggregate-free" : `cidr-aggregate-c${l}`;
      out.push(
        `<g class="cidr-aggregate-cell ${cls}" data-cell="${i}" role="gridcell" tabindex="${i === s.focus ? 0 : -1}" aria-label="${esc(cellLabel(s, i))}">`,
        `<rect x="${at(col)}" y="${at(row)}" width="${CELL}" height="${CELL}" rx="3"/>`,
        `<text class="cidr-aggregate-octet" x="${at(col) + 4}" y="${at(row) + 12}">${i}</text>`,
        l === NONE ? "" : `<text class="cidr-aggregate-letter" x="${at(col) + CELL / 2}" y="${at(row) + CELL - 9}" text-anchor="middle">${CUSTOMERS[l]}</text>`,
        `</g>`,
      );
    }
    out.push(`</g>`);
  }
  // Each more-specific in the default-free zone, outlined on the blocks it covers.
  for (const a of r.dfz) {
    if (a.origin === null) continue;
    const n = size(a);
    const row = a.start >> 3;
    const col = a.start & 7;
    const w = Math.min(n, 8);
    const h = Math.max(1, n / 8);
    out.push(
      `<rect class="cidr-aggregate-specific" x="${at(col) - 1.5}" y="${at(row) - 1.5}" width="${w * (CELL + GAP) - GAP + 3}" height="${h * (CELL + GAP) - GAP + 3}" rx="4"/>`,
    );
  }
  out.push(`</svg>`);
  return out.join("");
}

export function customers(s: State): string {
  const counts = CUSTOMERS.map((_, c) => s.labels.filter((l) => l === c).length);
  const rows = CUSTOMERS.map(
    (letter, c) =>
      `<li class="cidr-aggregate-cust">` +
      `<button type="button" name="brush" value="${c}" class="cidr-aggregate-brush cidr-aggregate-c${c}" aria-pressed="${s.brush === c}" disabled><i></i>${letter}</button>` +
      `<label><input type="checkbox" name="mh" value="${c}"${s.multihomed[c] ? " checked" : ""} disabled> multihomed</label>` +
      `<span class="cidr-aggregate-count" data-count="${c}">${counts[c]} × /24</span>` +
      `</li>`,
  );
  rows.push(
    `<li class="cidr-aggregate-cust"><button type="button" name="brush" value="${NONE}" class="cidr-aggregate-brush cidr-aggregate-free" aria-pressed="${s.brush === NONE}" disabled><i></i>none</button><span class="cidr-aggregate-hint">unassign</span></li>`,
  );
  return `<ul class="cidr-aggregate-custs" aria-label="Paint blocks for a customer">${rows.join("")}</ul>`;
}

const who = (c: number | null) => (c === null ? "provider (aggregate)" : `customer ${CUSTOMERS[c]}, multihomed`);

export function routes(s: State, r: Result): string {
  const dfz = r.dfz.map((a) => `<li><code>${text(a)}</code> <span>${esc(who(a.origin))}</span></li>`).join("");
  const internal = r.internal
    .map((x) => `<li><code>${text(x)}</code> <span>${x.to === NONE ? "discard" : `customer ${CUSTOMERS[x.to]}`}</span></li>`)
    .join("");
  return (
    `<p class="cidr-aggregate-head">Default-free zone: <strong>${r.dfz.length}</strong> route${r.dfz.length > 1 ? "s" : ""}</p><ul class="cidr-aggregate-routes">${dfz}</ul>` +
    `<details class="cidr-aggregate-inside"><summary>Inside the provider: ${r.internal.length} route${r.internal.length === 1 ? "" : "s"}</summary><ul class="cidr-aggregate-routes">${internal || "<li>none</li>"}</ul></details>`
  );
}

export function summary(s: State, r: Result): string {
  const extra = r.dfz.length - 1;
  return `${r.assigned} blocks assigned. Every router in the default-free zone carries ${r.dfz.length} route${r.dfz.length > 1 ? "s" : ""} for them: the /18${extra ? ` and ${extra} more-specific${extra > 1 ? "s" : ""} forced by multihoming` : ""}. Without aggregation it would carry ${r.assigned}.`;
}

export function render(): string {
  const s = initialState();
  const r = analyze(s.labels, s.multihomed);
  return [
    `<figure class="cidr-aggregate">`,
    `<div class="cidr-aggregate-body">`,
    `<div class="cidr-aggregate-grid" data-part="grid">${grid(s, r)}</div>`,
    `<div class="cidr-aggregate-side">`,
    `<div data-part="customers">${customers(s)}</div>`,
    `<div class="cidr-aggregate-out" data-part="routes" aria-live="polite">${routes(s, r)}</div>`,
    `</div>`,
    `</div>`,
    `<p class="cidr-aggregate-summary" data-part="summary">${esc(summary(s, r))}</p>`,
    `<figcaption>The provider holds 198.18.0.0/18; each square is one /24, numbered by its third octet. Pick a customer, then click or drag across squares to assign them; click a square of the same customer to free it. Outlined blocks are the more-specifics that multihomed customers put in every default-free-zone table.</figcaption>`,
    `</figure>`,
  ].join("");
}

export { CELLS };
