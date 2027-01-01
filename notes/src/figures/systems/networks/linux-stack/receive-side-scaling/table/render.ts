import { esc } from "#lib/format.ts";
import { CORES, SERVER, best, entryOf, handled, hashOf, loads, opening, type Move, type State } from "./model.ts";

const SCALE = 200; // percent of a core that the bars' width stands for
const hex = (n: number): string => n.toString(16);
const cores = (percent: number): string => (percent / 100).toFixed(2).replace(/0$/, "");

export function flowsHtml(s: State): string {
  return s.flows
    .map((f, i) => {
      const h = hashOf(f).toString(16).padStart(8, "0");
      return `<button type="button" name="flow" value="${i}" aria-pressed="${i === s.picked}" disabled><b>${f.name}</b> <span class="co-from">${esc(f.from)}</span> <span class="co-hash">${h.slice(0, 7)}<b>${h[7]}</b></span> <span class="co-size">${f.load}%</span></button>`;
    })
    .join("");
}

export function tableHtml(s: State): string {
  const picked = entryOf(s.flows[s.picked]);
  return s.table
    .map((core, i) => {
      const here = s.flows.filter((f) => entryOf(f) === i).map((f) => f.name);
      const label = `Entry ${hex(i)}, core ${core}${here.length ? `, flow ${here.join(" and ")}` : ""}. Press for the next core.`;
      return `<button type="button" name="entry" value="${i}" class="${here.length ? "co-used" : ""}${i === picked ? " co-picked" : ""}" aria-label="${label}" disabled><i>${hex(i)}</i><b>${core}</b><span>${here.join(" ")}</span></button>`;
    })
    .join("");
}

export function coresHtml(s: State): string {
  const load = loads(s);
  return load
    .map((l, c) => {
      let at = 0;
      const parts = s.flows
        .map((f, i) => ({ f, i }))
        .filter(({ f }) => s.table[entryOf(f)] === c)
        .map(({ f, i }) => {
          const left = at;
          at += f.load;
          const wide = Math.min(f.load, SCALE - left);
          return wide > 0 ? `<span class="${i === s.picked ? "co-picked" : ""}" style="left:${(left / SCALE) * 100}%;width:${(wide / SCALE) * 100}%"><b class="co-letter">${f.name}</b></span>` : "";
        })
        .join("");
      const over = l > 100 ? `<em style="width:${(Math.min(l, SCALE) - 100) / SCALE * 100}%"></em>` : "";
      return `<li><span class="co-core">core ${c}</span><span class="co-bar">${parts}${over}</span><span class="co-load${l > 100 ? " co-bad" : ""}">${l}%</span></li>`;
    })
    .join("");
}

export function sumHtml(s: State): string {
  const load = loads(s);
  const total = load.reduce((a, b) => a + b, 0);
  const done = handled(load);
  const top = best(s.flows);
  if (done === total) return `<b class="co-good">Nothing is dropped.</b> The flows bring ${cores(total)} cores’ worth of work, and all of it is processed.`;
  const big = s.flows.filter((f) => f.load > 100).map((f) => f.name);
  const lead = `<b class="co-bad">${Math.round((1 - done / total) * 100)}% is dropped.</b> The flows bring ${cores(total)} cores’ worth of work, and ${cores(done)} is processed.`;
  if (top > done) return `${lead} The best table for these flows would process ${top === total ? "all of it" : cores(top)}.`;
  const shared = s.flows.length - new Set(s.flows.map(entryOf)).size > 0;
  const why = big.length ? `${big.join(" and ")} alone need${big.length > 1 ? "" : "s"} more than a core.` : total > CORES * 100 ? "There is more work than cores." : shared ? "Flows in the same entry can’t be separated." : "";
  return `${lead} No other table does better. ${why}`;
}

export function moveHtml(m: Move | null): string {
  if (!m) return "Press an entry of the table to send its flows to the next core.";
  const along = m.flows.length ? `and ${m.flows.length > 1 ? "flows" : "flow"} ${m.flows.join(" and ")} moved with it` : "but no flow of this list has that digit";
  return `Entry ${hex(m.entry)} now names core ${m.to} instead of ${m.from}, ${along}.`;
}

/** The line below the address box, which says so when what stands there is no address. */
export const headHtml = (example: string | null): string =>
  example === null ? "Table: last digit of the hash, core" : `<span class="co-bad">Write it like ${esc(example)}.</span>`;

export function render(): string {
  const s = opening();
  const f = s.flows[s.picked];
  return `<p class="co-head">Flow to ${SERVER.ip.join(".")}:${SERVER.port} <span>hash, size</span></p>
<div class="co-flows" data-part="flows">${flowsHtml(s)}</div>
<div class="co-edit" data-part="edit"><label>Flow <b data-part="name">${f.name}</b> comes from <input type="text" name="from" value="${esc(f.from)}" size="21" maxlength="21" spellcheck="false" autocomplete="off" inputmode="text" disabled></label><label>and needs <input type="range" name="load" min="5" max="150" step="5" value="${f.load}" disabled> <output data-part="size">${f.load}%</output> of a core</label></div>
<p class="co-head" data-part="head" aria-live="polite">${headHtml(null)}</p>
<div class="co-table" data-part="table">${tableHtml(s)}</div>
<ol class="co-cores" data-part="cores">${coresHtml(s)}</ol>
<p class="co-axis" aria-hidden="true"><span>0</span><span>all of a core</span><span>200%</span></p>
<p class="co-sum" data-part="sum" aria-live="polite">${sumHtml(s)}</p>
<p class="co-move" data-part="move" aria-live="polite">${moveHtml(null)}</p>`;
}
