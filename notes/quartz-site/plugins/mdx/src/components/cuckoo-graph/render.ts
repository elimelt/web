// Markup for the cuckoo graph. The build renders the opening table (keys k1
// to k40), so the page shows a finished figure before the script runs; the
// client redraws from the same functions after every insertion, deletion and
// rehash, stepping through an insertion's evictions.

import { esc } from "../../shared/format";
import { components, ends, load, M, opening, type Move, type Table } from "./model";

export const W = 640;
const PAD = 10;
const R1 = 26;
const RH = 18;
export const H = 300;
const R2 = H - 26 - RH;
export const OPENING = 40;

export const sw = (m: number): number => (W - 2 * PAD) / m;
const xOf = (v: number, m: number): number => PAD + ((v % m) + 0.5) * sw(m);
export const slotName = (v: number, m: number): string => `T${v < m ? 1 : 2}[${v % m}]`;

export interface View {
  /** Occupancy to draw; the table's own unless an insertion is being stepped through. */
  slots: (string | null)[];
  /** Moves of the insertion being shown, and how many of them to draw. */
  moves: Move[];
  shown: number;
  selected: string | null;
  cursor: number;
  disabled: boolean;
}

export const plainView = (t: Table, cursor = 0, disabled = false): View => ({ slots: t.slots, moves: [], shown: 0, selected: null, cursor, disabled });

export function svg(t: Table, view: View): string {
  const m = t.m;
  const { comp, list } = components(t);
  const state = new Map(list.map((c) => [c.id, c.state]));
  const where = new Map<string, number>();
  view.slots.forEach((k, v) => {
    if (k !== null) where.set(k, v);
  });
  const selComp = view.selected !== null ? comp[ends(t, view.selected)[0]] : null;
  const chain = new Set(view.moves.slice(0, view.shown).map((mv) => mv.key));
  const parts: string[] = [];
  parts.push(
    `<text class="cuckoo-graph-label" x="${PAD}" y="${R1 - 8}">table 1: slot h₁(key)</text>`,
    `<text class="cuckoo-graph-label" x="${PAD}" y="${R2 + RH + 18}">table 2: slot h₂(key)</text>`,
  );
  // Edges: one per key, from its table-1 slot to its table-2 slot.
  const y1 = R1 + RH;
  const y2 = R2;
  const edgeParts: string[] = [];
  for (const k of t.keys) {
    const [a, b] = ends(t, k);
    const st = state.get(comp[a])!;
    const placed = where.get(k);
    const unplaced = t.unplaced.includes(k) && placed === undefined;
    const dim = (selComp !== null && comp[a] !== selComp) || (chain.size > 0 && !chain.has(k));
    const cls = `cuckoo-graph-edge cuckoo-graph-${st}${unplaced ? " cuckoo-graph-unplaced" : ""}${dim ? " cuckoo-graph-dim" : ""}${view.selected === k ? " cuckoo-graph-sel" : ""}${chain.has(k) ? " cuckoo-graph-chain" : ""}`;
    const xa = xOf(a, m);
    const xb = xOf(b, m);
    let stub = "";
    if (placed !== undefined) {
      // A short heavy segment at the end where the key sits.
      const top = placed < m;
      const [sx, sy, ex, ey] = top ? [xa, y1, xb, y2] : [xb, y2, xa, y1];
      const len = Math.hypot(ex - sx, ey - sy);
      const f = 16 / len;
      stub = `<line class="cuckoo-graph-stub" x1="${sx}" y1="${sy}" x2="${sx + (ex - sx) * f}" y2="${sy + (ey - sy) * f}"/>`;
    }
    edgeParts.push(`<g class="${cls}" data-key="${esc(k)}"><line x1="${xa}" y1="${y1}" x2="${xb}" y2="${y2}"/>${stub}</g>`);
  }
  parts.push(`<g class="cuckoo-graph-edges">${edgeParts.join("")}</g>`);
  // Step labels for the insertion being shown.
  view.moves.slice(0, view.shown).forEach((mv, i) => {
    const top = mv.to < m;
    parts.push(`<text class="cuckoo-graph-step" x="${xOf(mv.to, m)}" y="${top ? R1 + RH + 13 : R2 - 5}" text-anchor="middle">${i + 1}</text>`);
  });
  // Slots, one roving tab stop for the whole grid.
  const slotParts: string[] = [];
  for (let v = 0; v < 2 * m; v++) {
    const k = view.slots[v];
    const st = k !== null ? state.get(comp[v])! : null;
    const dim = selComp !== null && comp[v] !== selComp;
    const cls = `cuckoo-graph-slot${st ? ` cuckoo-graph-${st} cuckoo-graph-full` : ""}${dim ? " cuckoo-graph-dim" : ""}${view.selected !== null && k === view.selected ? " cuckoo-graph-sel" : ""}`;
    const label = `${slotName(v, m)}: ${k === null ? "empty" : `holds ${k}`}`;
    slotParts.push(
      `<rect class="${cls}" data-v="${v}" x="${PAD + (v % m) * sw(m) + 0.5}" y="${v < m ? R1 : R2}" width="${sw(m) - 1}" height="${RH}" tabindex="${!view.disabled && v === view.cursor ? 0 : -1}" role="button" aria-label="${esc(label)}"${view.disabled ? ` aria-disabled="true"` : ""}/>`,
    );
  }
  parts.push(`<g class="cuckoo-graph-slots" role="group" aria-label="Slots of the two tables. Arrow keys move between slots, Enter jumps to the other slot of the key there, Delete removes it.">${slotParts.join("")}</g>`);
  const label = `Cuckoo graph of ${t.keys.length} keys in two tables of ${m} slots.`;
  return `<svg class="cuckoo-graph-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="${label}">${parts.join("")}</svg>`;
}

const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? "" : "s"}`;

export function stats(t: Table): string {
  const { list } = components(t);
  const withKeys = list.filter((c) => c.edges > 0);
  const n = { tree: 0, cycle: 0, over: 0 };
  for (const c of withKeys) n[c.state]++;
  const a = load(t);
  const largest = withKeys.reduce((x, c) => Math.max(x, c.vertices), 0);
  return [
    `<div class="cuckoo-graph-loadrow"><span>Load <strong>${a.toFixed(2)}</strong> (${t.keys.length} keys, ${2 * t.m} slots)</span>`,
    `<div class="cuckoo-graph-meter"><div class="cuckoo-graph-fill" style="width:${Math.min(100, a * 100).toFixed(2)}%"></div><span class="cuckoo-graph-half"><span>1/2</span></span></div></div>`,
    `<p class="cuckoo-graph-comps"><span class="cuckoo-graph-key cuckoo-graph-tree"></span>${plural(n.tree, "tree")} <span class="cuckoo-graph-key cuckoo-graph-cycle"></span>${n.cycle} with one cycle <span class="cuckoo-graph-key cuckoo-graph-over"></span>${n.over} with two or more cycles; the largest spans ${largest} of ${2 * t.m} slots${t.unplaced.length ? `; <strong>${plural(t.unplaced.length, "key")} not placed</strong>` : ""}</p>`,
  ].join("");
}

export function describeInsert(t: Table, key: string, ok: boolean, moves: Move[]): string {
  const m = t.m;
  if (!moves.length) return `${key} is already in the table.`;
  if (!ok) {
    const { comp, list } = components(t);
    const c = list.find((x) => x.id === comp[ends(t, key)[0]])!;
    return `${key} could not be placed: with it, its component has ${c.vertices} slots and ${c.edges} keys, more keys than slots, and the eviction walk stopped after ${moves.length} moves. The table is unchanged; ${key} is drawn dashed until a rehash, or a deletion in its component, makes room.`;
  }
  const steps = moves.slice(0, 6).map((mv, i) => `${i === 0 ? "" : `evicts ${mv.key}, which moves to `}${slotName(mv.to, m)}`);
  const more = moves.length > 6 ? `, … ` : ". ";
  return `${key} → ${steps.join(", ")}${more}${moves.length === 1 ? "No eviction." : `${moves.length} moves in all.`}`;
}

export function describeSlot(t: Table, v: number, key: string | null): string {
  const m = t.m;
  if (key === null) return `${slotName(v, m)} is empty.`;
  const [a, b] = ends(t, key);
  const other = v === a ? b : a;
  const { comp, list } = components(t);
  const c = list.find((x) => x.id === comp[v])!;
  const word = c.state === "tree" ? "a tree" : c.state === "cycle" ? "one cycle" : "two or more cycles";
  return `${key} is in ${slotName(v, m)}; its other slot is ${slotName(other, m)}. Its component has ${c.vertices} slots and ${c.edges} keys: ${word}.`;
}

export interface Props {
  [key: string]: unknown;
}

export function render(_props: Props = {}): string {
  const t = opening(OPENING);
  return [
    `<figure class="cuckoo-graph">`,
    `<div class="cuckoo-graph-plot" data-part="plot">${svg(t, plainView(t, 0, true))}</div>`,
    `<form class="cuckoo-graph-controls" data-part="form"><label class="cuckoo-graph-input"><span>Key</span><input type="text" name="key" maxlength="24" spellcheck="false" autocomplete="off" placeholder="any text" disabled></label><button type="submit" name="insert" disabled>Insert</button><button type="button" name="next" disabled>Insert k${OPENING + 1}</button><button type="button" name="eight" disabled>Insert 8 more</button><button type="button" name="rehash" disabled>Rehash</button><button type="button" name="clear" disabled>Clear</button></form>`,
    `<p class="cuckoo-graph-status" data-part="status" aria-live="polite">Keys k1 to k${OPENING} inserted with the first pair of hash functions. Click a slot to see its key's component; Delete removes the key in a focused slot.</p>`,
    `<div class="cuckoo-graph-stats" data-part="stats">${stats(t)}</div>`,
    `<figcaption>Cuckoo hashing with two tables of ${M} slots, run in the browser with seeded hash functions. Each key is a line between its two candidate slots, with a short heavy stub at the end it occupies; lines and slots are colored by their component of the cuckoo graph: blue for a tree, orange for a component with one cycle, red for one with more keys than slots, where some key cannot be placed. An insertion's evictions are numbered in order.</figcaption>`,
    `</figure>`,
  ].join("");
}
