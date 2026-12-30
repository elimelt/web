// Still figure: for each program, what config would read if the power failed
// at each second after "saved", with every write that was sent landed.
import { cut, parse, place, tape } from "../power-cut/model.ts";

export const SPAN = 50;
export const PROGRAMS: [string, string][] = [
  ["truncate", "Empty the file, write it again"],
  ["truncate-x", "The same, while another program calls fsync"],
  ["rename", "New file, rename"],
  ["rename-d", "New file, rename, fsync the directory"],
  ["rename-f", "New file, fsync it, rename"],
  ["rename-fd", "New file, fsync it, rename, fsync the directory"],
];

export interface Span { config: string; from: number; to: number }

export function spans(name: string): Span[] {
  const rows = tape(parse(name).program);
  const start = place(rows, "saved");
  const t0 = rows[start - 1].t;
  const out: Span[] = [{ config: cut(rows, start, new Set()).found.config, from: 0, to: SPAN }];
  for (let k = start + 1; k <= rows.length; k++) {
    const config = cut(rows, k, new Set()).found.config;
    const last = out.at(-1)!;
    if (config === last.config) continue;
    last.to = rows[k - 1].t - t0;
    out.push({ config, from: last.to, to: SPAN });
  }
  return out;
}

const KIND: Record<string, [string, string]> = { O6000: ["old", "old"], N6000: ["new", "new"], empty: ["none", "empty"] };

function bar(name: string): string {
  const s = spans(name);
  const words = s.map((x) => `${KIND[x.config][1]} from ${Math.round(x.from)} s`).join(", ");
  return `<span class="bar" role="img" aria-label="${words}">${s
    .map((x) => `<i class="${KIND[x.config][0]}${x.to - x.from < SPAN / 7 ? " short" : ""}" style="width:${(((x.to - x.from) / SPAN) * 100).toFixed(2)}%">${KIND[x.config][1]}</i>`)
    .join("")}</span>`;
}

export function render(): string {
  const axis = `<span class="axis" aria-hidden="true">${[0, 10, 20, 30, 40, 50].map((t) => `<span style="left:${(t / SPAN) * 100}%">${t}${t === 50 ? " s" : ""}</span>`).join("")}</span>`;
  return `<div class="head"><span></span><span>with <code>auto_da_alloc</code></span><span>without it</span></div>${PROGRAMS.map(
    ([name, says]) => `<div class="row"><span class="says">${says}</span><small class="which">with</small>${bar(name)}<small class="which">without</small>${bar(`${name}-raw`)}</div>`,
  ).join("")}<div class="row foot"><span class="says">seconds after <q>saved</q></span>${axis}${axis}</div>`;
}
