import { esc } from "#lib/format.ts";
import { at, STEPS } from "./model.ts";

const ALL = at("told");
const pc = (d: number): string => `${((d / ALL) * 100).toFixed(2)}%`;
const seg = (cls: string, from: number, to: number, words: string): string =>
  `<span class="${cls}" style="left:${pc(from)};width:${pc(to - from)}"><b>${words}</b><small>${to - from} days</small></span>`;

function strip(): string {
  const [entry, noticed] = [at("entry"), at("noticed")];
  const bars = seg("open", 0, entry, "unpatched") + seg("in", entry, noticed, "access") + seg("known", noticed, ALL, "not public");
  const ends = ([
    ["", 0, "Mar 7", "patch"],
    ["mid", entry, "May 13", "entry"],
    ["mid", noticed, "Jul 29", "detected"],
    ["end", ALL, "Sep 7", "public"],
  ] as const)
    .map(([c, d, date, what]) => `<span class="${c}" style="left:${pc(d)}"><b>${date}</b><small>${what}</small></span>`)
    .join("");
  return `<div class="line" aria-hidden="true"><div class="early"><span style="left:${pc(at("found"))}">Mar 10: portal tested for the flaw</span><span style="left:${pc(at("scan"))}">Mar 15: company’s scan misses it</span></div><div class="bar">${bars}</div><div class="ends">${ends}</div></div>`;
}

export function render(): string {
  const rows = STEPS.map(
    (x) => `<li class="step"><div class="what"><b>${x.name}</b><small>${x.when}</small></div>
<p><small>condition</small>${esc(x.needed)}</p>
<p><small>evidence</small>${esc(x.left)}</p>
<div class="own"><small>missing control, ${x.kind}</small><b>${esc(x.control)}</b><span>${esc(x.basis)}</span></div></li>`,
  ).join("");
  return `${strip()}<ol class="steps">${rows}</ol>`;
}
