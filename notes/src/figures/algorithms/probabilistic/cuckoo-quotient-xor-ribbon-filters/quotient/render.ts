// The hashes above, cut into home and rest; below them the eight slots with their three marks.

import { WORDS } from "../letters/model.ts";
import { HOME, REST, bits, fill, hash, type Slot } from "./model.ts";

const MARKS: { name: string; on: (s: Slot) => boolean }[] = [
  { name: "home of some hash", on: (s) => s.wanted },
  { name: "same home as the slot to its left", on: (s) => s.same },
  { name: "pushed out of its home", on: (s) => s.pushed },
];

export function render(): string {
  const hashes = [...WORDS]
    .sort((a, b) => hash(a) - hash(b))
    .map((w) => { const h = bits(hash(w), HOME + REST); return `<li><b>${w}</b> <span class="fq-home">${h.slice(0, HOME)}</span> <span>${h.slice(HOME)}</span></li>`; })
    .join("");
  const slots = fill(WORDS.map(hash));
  const cells = (f: (s: Slot, i: number) => string) => slots.map((s, i) => `<td>${f(s, i)}</td>`).join("");
  return `<ul>${hashes}</ul>
<table><thead><tr><th scope="row">slot</th>${slots.map((_, i) => `<th scope="col">${i}<small class="fq-home">${bits(i, HOME)}</small></th>`).join("")}</tr></thead>
<tbody><tr class="fq-slots"><th scope="row">stored</th>${cells((s) => (s.full ? `<span>${bits(s.rest, REST)}</span>` : `<span class="fq-empty"></span>`))}</tr>
${MARKS.map((m) => `<tr class="fq-mark"><th scope="row">${m.name}</th>${cells((s) => (m.on(s) ? `<i role="img" aria-label="yes"></i>` : ""))}</tr>`).join("")}</tbody></table>`;
}
