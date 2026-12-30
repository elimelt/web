// Markup for the Florence figure: the map, twice (one layout for a phone), and
// the line on which the two numbers meet.

import { NARROW, WIDE, boxWidth, marks, type Layout } from "./layout.ts";
import { FAMILIES, MARRIAGES, STATES, floor, groups, missed, sentence, type State } from "./model.ts";

const claimLabel = (s: State, i: number): string => {
  const [a, b] = MARRIAGES[i];
  return `${a} and ${b}, ${s.claims.includes(i) ? "in the bound" : "not in the bound"}${missed(s.picked).includes(i) ? ", neither picked" : ""}`;
};
const pickLabel = (s: State, f: string): string => `${f}, ${s.picked.includes(f) ? "picked" : "not picked"}`;

function map(l: Layout, s: State): string {
  const out = missed(s.picked);
  const lines = MARRIAGES.map(([a, b], i) => {
    const [p, q] = [l.at[a], l.at[b]];
    const d = `x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}"`;
    const cls = ["fl-tie", s.claims.includes(i) && "fl-claimed", out.includes(i) && "fl-missed"].filter(Boolean).join(" ");
    return `<g class="${cls}" data-tie="${i}" role="button" tabindex="${i ? -1 : 0}" aria-pressed="${s.claims.includes(i)}" aria-label="${claimLabel(s, i)}"><line class="fl-hit" ${d}/><line class="fl-line" ${d}/></g>`;
  });
  const names = FAMILIES.map((f, i) => {
    const w = boxWidth(l, f);
    const [x, y] = l.at[f];
    return `<g class="fl-family${s.picked.includes(f) ? " fl-picked" : ""}" data-family="${f}" role="button" tabindex="${i ? -1 : 0}" aria-pressed="${s.picked.includes(f)}" aria-label="${pickLabel(s, f)}"><rect x="${x - w / 2}" y="${y - l.tall / 2}" width="${w}" height="${l.tall}" rx="5"/><text x="${x}" y="${y + l.font * 0.35}">${f}</text></g>`;
  });
  return `<svg class="fl-map fl-${l.name}" viewBox="0 0 ${l.width} ${l.height}" width="${l.width}" height="${l.height}" font-size="${l.font}" role="group" aria-label="Fifteen families and twenty marriages">
<g data-part="fills">${fills(l, s)}</g><g role="group" aria-label="Marriages. Arrow keys move along them.">${lines.join("")}</g><g data-part="marks">${numbers(l, s)}</g><g role="group" aria-label="Families. Arrow keys move along them.">${names.join("")}</g></svg>`;
}

/** Three families that need two picks are drawn as an area. */
export const fills = (l: Layout, s: State): string =>
  groups(s.claims)
    .filter((g) => g.needs === 2)
    .map((g) => `<path class="fl-area" d="M${g.families.map((f) => l.at[f].join(" ")).join("L")}Z"/>`)
    .join("");

export const numbers = (l: Layout, s: State): string =>
  groups(s.claims)
    .flatMap((g) => marks(l, g))
    .map(({ at: [x, y], text }) => `<g class="fl-mark"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9"/><text x="${x.toFixed(1)}" y="${(y + 4.3).toFixed(1)}">${text}</text></g>`)
    .join("");

const place = (n: number): string => `${((n / FAMILIES.length) * 100).toFixed(2)}%`;

export function scale(s: State): string {
  const low = floor(s.claims);
  const n = s.picked.length;
  const out = missed(s.picked).length;
  const met = !out && low === n;
  const gap = !out && !met ? `<i class="fl-gap" style="left:${place(low)};width:${place(n - low)}"></i>` : "";
  const ticks = [0, 5, 10, 15].map((t) => `<i class="fl-tick${t ? "" : " fl-first"}${t === 15 ? " fl-last" : ""}" style="left:${place(t)}">${t}</i>`).join("");
  const flag = (cls: string, at: number, text: string) => `<span class="fl-flag ${cls}${at > 7 ? " fl-left" : ""}" style="left:${place(at)}">${text}</span>`;
  return `<div class="fl-top">${flag(`fl-n${out ? " fl-open" : ""}`, n, `<b>${n}</b> picked${out ? `, ${out} uncovered` : ""}`)}</div>
<div class="fl-track${met ? " fl-met" : ""}">${gap}${ticks}</div>
<div class="fl-below">${flag("fl-low", low, `<b>${low}</b> needed`)}</div>`;
}

export const LAYOUTS = [WIDE, NARROW];
export { claimLabel, pickLabel };

export function render(s: State = STATES.met): string {
  return `${LAYOUTS.map((l) => map(l, s)).join("")}
<div class="fl-foot"><div class="fl-scale" data-part="scale">${scale(s)}</div><span class="fl-again"><button type="button" data-part="reset" aria-disabled="true">Reset</button></span></div>
<p class="fl-say" data-part="say" aria-live="polite">${sentence(s)}</p>`;
}
