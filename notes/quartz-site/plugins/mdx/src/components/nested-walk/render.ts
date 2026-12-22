// Markup for the nested page-walk figure, a static figure: the same TLB miss
// drawn as a grid of memory references in four configurations side by side.
// In a nested walk the columns are the guest-physical addresses the walk must
// translate (gCR3, then each guest entry's pointer, then the data page), the
// rows are the host levels each translation reads, and the bottom row is the
// guest's own entries. Each cell is one memory reference, numbered in the
// order the hardware makes it. Every grid is computed by walk() at build time.

import { esc } from "../../shared/format";
import { PAGE_LABEL, PRESETS, levelName, nativeRefs, nestedRefs, smaller, walk, type Ref, type Walk } from "./model";

export interface Props {
  caption?: unknown;
}

/** The panels, in order: the full walk, large pages, idealized caching, shadow paging. */
export const PANELS: { key: string; title: string }[] = [
  { key: "full", title: "Nested paging, 4-level guest on 4-level EPT, 4 KiB pages" },
  { key: "huge", title: "Nested paging, 2 MiB pages on both sides" },
  { key: "cached", title: "Nested paging, host translations of guest tables cached (idealized)" },
  { key: "shadow", title: "Shadow paging, 4 KiB pages" },
];

const twoLine = (long: string, short: string) => `<span class="nw-long">${esc(long)}</span><span class="nw-short">${esc(short)}</span>`;

/** The grid of references, every one numbered in the order the hardware makes it. */
export function grid(w: Walk): string {
  const s = w.settings;
  const order = new Map<string, number>();
  const key = (r: Ref) => `${r.kind}:${r.col}:${r.hostLevel}`;
  w.refs.forEach((r, i) => order.set(key(r), i));
  const saved = new Set(w.saved.map(key));
  const cell = (r: Ref, cls: string) => {
    const k = key(r);
    if (saved.has(k)) return `<div class="nw-cell nw-saved" title="cached, not read">hit</div>`;
    const i = order.get(k);
    if (i === undefined) return `<div class="nw-cell nw-none"></div>`;
    return `<div class="nw-cell ${cls}">${i + 1}</div>`;
  };
  const parts: string[] = [];
  const n = s.guestLevels;

  if (s.mode === "shadow") {
    const cols = w.g;
    parts.push(`<div class="nw-corner"></div>`);
    for (let c = 0; c < cols; c++) {
      const level = n - c;
      const leaf = c === cols - 1;
      parts.push(`<div class="nw-ch"><b>L${level}</b>${twoLine(leaf ? `${levelName(level)} leaf` : levelName(level), leaf ? "leaf" : levelName(level))}</div>`);
    }
    parts.push(`<div class="nw-rh">${twoLine("shadow table", "shadow")}</div>`);
    for (let c = 0; c < cols; c++) parts.push(cell({ kind: "shadow", col: c, guestLevel: n - c, hostLevel: 0, label: "" }, "nw-shadow"));
    return wrap(w, cols, parts);
  }

  const cols = w.g + 1;
  const m = s.hostLevels;
  parts.push(`<div class="nw-corner"></div>`);
  for (let c = 0; c < cols; c++) {
    const data = c === w.g;
    const top = c === 0 ? "gCR3" : `gL${n - c + 1}`;
    const long = data ? `data, ${PAGE_LABEL[s.guestPage]}` : `L${n - c} table`;
    const short = data ? "data" : `L${n - c}`;
    parts.push(`<div class="nw-ch${data ? " nw-data" : ""}"><b>${top}</b>${twoLine(long, short)}</div>`);
  }
  for (let j = 0; j < w.h; j++) {
    const hl = m - j;
    const leaf = hl === w.hostLeaf;
    parts.push(`<div class="nw-rh">${twoLine(`host L${hl}${leaf ? " leaf" : ""}`, `hL${hl}`)}</div>`);
    for (let c = 0; c < cols; c++) {
      parts.push(cell({ kind: "host", col: c, guestLevel: 0, hostLevel: hl, label: "" }, "nw-host"));
    }
  }
  parts.push(`<div class="nw-rh">${twoLine("guest entry", "guest")}</div>`);
  for (let c = 0; c < cols; c++) parts.push(cell({ kind: "guest", col: c, guestLevel: 0, hostLevel: 0, label: "" }, "nw-guest"));
  return wrap(w, cols, parts);
}

function wrap(w: Walk, cols: number, parts: string[]): string {
  const label =
    w.settings.mode === "shadow"
      ? `Shadow walk: ${w.refs.length} references, one per shadow table level.`
      : `Nested walk: ${w.refs.length} references in ${w.g + 1} columns, one per guest-physical address translated, and ${w.h} host levels per translation.`;
  return `<div class="nw-grid" style="--nw-cols: ${cols}" role="img" aria-label="${esc(label)}">${parts.join("")}</div>`;
}

/** Every cell kind any panel uses. */
export function legend(): string {
  return [
    `<span class="nw-key nw-k-host">host (EPT) entry read</span>`,
    `<span class="nw-key nw-k-guest">guest entry read</span>`,
    `<span class="nw-key nw-k-shadow">shadow entry read</span>`,
    `<span class="nw-key nw-k-saved">cached, not read</span>`,
  ].join("");
}

/** The count set against the closed form and the native walk. */
export function formula(w: Walk): string {
  const s = w.settings;
  const native = nativeRefs(s);
  if (s.mode === "shadow") {
    const leaf = smaller(s.guestPage, s.hostPage);
    const why = s.guestPage === s.hostPage ? "" : `, the smaller of the guest's ${PAGE_LABEL[s.guestPage]} and the host's ${PAGE_LABEL[s.hostPage]} page`;
    return `One read per shadow level down to a ${PAGE_LABEL[leaf]} leaf${why}, as on bare metal. The hypervisor instead traps the guest's page-table writes. Nested paging at these settings: ${nestedRefs(s)}.`;
  }
  const { g, h } = w;
  const full = g + (g + 1) * h;
  if (s.cached) {
    return `The ${g} host walks for guest table pages all hit; the walk for the data page remains: g + h = ${g} + ${h} = ${g + h}, of ${full}. A native walk reads ${native}.`;
  }
  return `g = ${g} guest entries, h = ${h} host entries per translation: g + (g + 1) × h = ${g} + ${g + 1} × ${h} = ${full}, which is (g + 1)(h + 1) − 1. A native walk reads ${native}.`;
}

/** One panel: its title, the count with its arithmetic, and the grid. */
export function panel(key: string, title: string): string {
  const w = walk(PRESETS[key]);
  return `<section class="nw-panel nw-panel-${key}"><p class="nw-title">${esc(title)}: <b>${w.refs.length}</b> references</p>${grid(w)}<p class="nw-formula">${esc(formula(w))}</p></section>`;
}

export function caption(): string {
  return "The memory references one TLB miss costs, counted from the walk's definition with no paging-structure caches except where the third panel assumes them. In a nested walk each column is a guest-physical address the hardware must translate through the host table before it can use it; each cell is one 8-byte entry read, numbered in the order the hardware reads them. The count g + (g + 1)h is from Bhargava, Serebrin, Spadini and Manne, ASPLOS 2008.";
}

export function render(props: Props = {}): string {
  const cap = typeof props.caption === "string" && props.caption.trim() ? props.caption : caption();
  return `<figure class="nw" aria-label="Two-dimensional page walk in four configurations">
<div class="nw-legend" aria-hidden="true">${legend()}</div>
<div class="nw-panels">${PANELS.map((p) => panel(p.key, p.title)).join("")}</div>
<figcaption>${esc(cap)}</figcaption>
</figure>`;
}
