// Markup for the stable lattice figure: the preference table, whose names the
// reader drags within a row, and the Hasse diagram of every stable matching
// of the instance. The build renders the opening instance with its controls
// disabled; the client redraws the same parts after every edit.

import { esc } from "../../shared/format";
import { clonePrefs, DEFAULT, KNUTH, lattice, type Lattice, type Prefs } from "./model";

const P = "stable-lattice";

export type Side = "comp" | "stud";

export interface State {
  prefs: Prefs;
  /** Key of the selected stable matching, or null for the company-optimal one. */
  selected: string | null;
}

export const PRESETS: Record<string, Prefs> = { default: DEFAULT, knuth: KNUTH };

export const nameOf = (side: Side, i: number): string => (side === "comp" ? `C${i + 1}` : `S${i + 1}`);
const other = (side: Side): Side => (side === "comp" ? "stud" : "comp");
const ordinal = (k: number) => ["first", "second", "third", "fourth", "fifth"][k] ?? `${k + 1}th`;

export function selectedIndex(state: State, lat: Lattice): number {
  const i = state.selected ? lat.nodes.findIndex((n) => n.key === state.selected) : -1;
  return i >= 0 ? i : lat.compTop;
}

/** The chips of one preference row; the partner in the selected matching is filled. */
export function chips(state: State, lat: Lattice, side: Side, row: number, disabled: boolean): string {
  const m = lat.nodes[selectedIndex(state, lat)].m;
  const partner = side === "comp" ? m[row] : m.indexOf(row);
  const list = state.prefs[side][row];
  return list
    .map((x, k) => {
      const name = nameOf(other(side), x);
      const cls = x === partner ? ` ${P}-partner` : "";
      return `<button type="button" class="${P}-chip${cls}" data-side="${side}" data-row="${row}" data-idx="${k}" data-key="${side}-${row}-${x}" aria-label="${name}, ${ordinal(k)} choice of ${nameOf(side, row)}${x === partner ? ", its partner in the selected matching" : ""}. Drag it, or press the left and right arrow keys, to move it."${disabled ? " disabled" : ""}>${name}</button>`;
    })
    .join("");
}

function table(state: State, lat: Lattice, disabled: boolean): string {
  const n = state.prefs.comp.length;
  const group = (side: Side, title: string) => {
    const rows = Array.from(
      { length: n },
      (_, r) =>
        `<div class="${P}-row" role="group" aria-label="${nameOf(side, r)}'s list, best first"><span class="${P}-who">${nameOf(side, r)}</span><span class="${P}-chips" data-chips="${side}-${r}">${chips(state, lat, side, r, disabled)}</span></div>`,
    ).join("");
    return `<div class="${P}-group"><div class="${P}-gh">${title}</div>${rows}</div>`;
  };
  return group("comp", "Companies rank students, best first") + group("stud", "Students rank companies, best first");
}

// ---- The Hasse diagram.

export const LW = 340;
const NW = 92;
const NH = 40;
const STEP = 60;
const TOP = 30;

export const latticeHeight = (lat: Lattice): number => TOP * 2 + NH + STEP * Math.max(0, ...lat.nodes.map((n) => n.level));

function positions(lat: Lattice): [number, number][] {
  const byLevel = new Map<number, number[]>();
  lat.nodes.forEach((n, i) => byLevel.set(n.level, [...(byLevel.get(n.level) ?? []), i]));
  const pos: [number, number][] = new Array(lat.nodes.length);
  for (const [level, ids] of byLevel) {
    ids.forEach((id, k) => {
      pos[id] = [(LW * (k + 1)) / (ids.length + 1), TOP + NH / 2 + level * STEP];
    });
  }
  return pos;
}

export function latticeSvg(state: State, lat: Lattice, live = false): string {
  const pos = positions(lat);
  const sel = selectedIndex(state, lat);
  const parts: string[] = [];
  for (const [u, v] of lat.covers) {
    parts.push(`<line class="${P}-cover" x1="${pos[u][0]}" y1="${pos[u][1] + NH / 2}" x2="${pos[v][0]}" y2="${pos[v][1] - NH / 2}"/>`);
  }
  lat.nodes.forEach((node, i) => {
    const [x, y] = pos[i];
    const partners = node.m.map((s) => `S${s + 1}`).join(" ");
    const tags = [i === lat.compTop ? "companies propose" : "", i === lat.studBottom ? "students propose" : ""].filter(Boolean);
    const cls = `${P}-node${i === sel ? ` ${P}-sel` : ""}${tags.length ? ` ${P}-gs` : ""}`;
    const label = `Stable matching ${node.m.map((s, c) => `C${c + 1} with S${s + 1}`).join(", ")}. Company rank sum ${node.compSum}, student rank sum ${node.studSum}.${tags.length ? ` Gale-Shapley result when ${tags.join(" and when ")}.` : ""}`;
    parts.push(
      `<g class="${cls}" data-key="${node.key}"${live ? ` tabindex="0"` : ""} role="button" aria-pressed="${i === sel}" aria-label="${esc(label)}">`,
      `<rect x="${x - NW / 2}" y="${y - NH / 2}" width="${NW}" height="${NH}" rx="6"/>`,
      `<text class="${P}-pairs" x="${x}" y="${y - 3}" text-anchor="middle">${partners}</text>`,
      `<text class="${P}-sums" x="${x}" y="${y + 13}" text-anchor="middle">C ${node.compSum} · S ${node.studSum}</text>`,
      `</g>`,
    );
  });
  const top = pos[lat.compTop];
  const bottom = pos[lat.studBottom];
  if (lat.compTop === lat.studBottom) {
    parts.push(`<text class="${P}-tag" x="${top[0]}" y="${top[1] - NH / 2 - 8}" text-anchor="middle">both sides proposing end here</text>`);
  } else {
    parts.push(
      `<text class="${P}-tag" x="${top[0]}" y="${top[1] - NH / 2 - 8}" text-anchor="middle">▲ companies propose</text>`,
      `<text class="${P}-tag" x="${bottom[0]}" y="${bottom[1] + NH / 2 + 17}" text-anchor="middle">▼ students propose</text>`,
    );
  }
  return parts.join("");
}

export function summary(state: State, lat: Lattice): string {
  const k = lat.nodes.length;
  const head = `${k} of ${lat.total} matchings ${k === 1 ? "is" : "are"} stable.`;
  if (k === 1) return `${head} Gale-Shapley returns it whichever side proposes.`;
  const t = lat.nodes[lat.compTop];
  const b = lat.nodes[lat.studBottom];
  return `${head} Companies proposing reach the top (company rank sum ${t.compSum}, student ${t.studSum}); students proposing reach the bottom (${b.compSum} and ${b.studSum}).`;
}

export function selectedText(state: State, lat: Lattice): string {
  const node = lat.nodes[selectedIndex(state, lat)];
  return `Selected: ${node.m.map((s, c) => `C${c + 1}–S${s + 1}`).join(", ")}. Its partners are filled in the table.`;
}

export function initialState(preset: unknown): State {
  const p = PRESETS[typeof preset === "string" && preset in PRESETS ? preset : "default"];
  return { prefs: clonePrefs(p), selected: null };
}

export function render(props: Record<string, unknown> = {}): string {
  const state = initialState(props.preset);
  const lat = lattice(state.prefs);
  const h = latticeHeight(lat);
  return `<figure class="${P}" data-preset="${typeof props.preset === "string" && props.preset in PRESETS ? props.preset : "default"}" aria-label="Every stable matching of a four-by-four instance, as a lattice">
<div class="${P}-body">
<div class="${P}-prefs" data-part="prefs">${table(state, lat, true)}</div>
<div class="${P}-right">
<svg class="${P}-svg" data-part="lattice" viewBox="0 0 ${LW} ${h}" style="aspect-ratio:${LW}/${h}" role="group" aria-label="Lattice of stable matchings, best for the companies at the top">${latticeSvg(state, lat)}</svg>
<p class="${P}-selected" data-part="selected">${selectedText(state, lat)}</p>
</div>
</div>
<p class="${P}-summary" data-part="summary" aria-live="polite">${summary(state, lat)}</p>
<figcaption>Each box is a stable matching, written as the partners of C1 to C4, with each side's rank sum (a first choice counts 1). A line joins two matchings when the upper one is at least as good for every company and nothing lies between them. Drag names within a row to change a list; click a box to see its pairs in the table. All 24 matchings are checked for stability on every edit.</figcaption>
</figure>`;
}
