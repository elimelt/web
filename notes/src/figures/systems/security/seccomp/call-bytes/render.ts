// Markup for the 64 bytes: the call before and after, a row for each field of
// struct seccomp_data, and a mark on each byte that moved.
import { esc } from "#lib/format.ts";
import { bytes, changed, code, DOORS, NUMBERS, valid } from "./model.ts";

const hex = (b: number): string => b.toString(16).padStart(2, "0");

const FIELDS: [name: string, at: number, size: number][] = [
  ["nr", 0, 4], ["arch", 4, 4], ["instruction_<wbr>pointer", 8, 8], ...[0, 1, 2, 3, 4, 5].map((i): [string, number, number] => [`args[${i}]`, 16 + 8 * i, 8]),
];

function says(row: number, state: string): string {
  const door = DOORS[state.split("/")[0]];
  if (row === 0) return NUMBERS[door.id];
  if (row === 1) return door.id === "int80" ? "i386, 32-bit" : "x86-64";
  if (row === 2) return "after the instruction";
  return door.notes[row - 3] ?? "";
}

function now(state: string, off: boolean): string {
  const [d, ...picks] = state.split("/");
  let i = 0;
  return DOORS[d].code
    .map((c) => {
      if (typeof c === "string") return esc(c);
      const at = i++;
      const text = c.options.find(([id]) => id === picks[at])![1];
      return `<button type="button" data-part="${at}" aria-label="${c.name} ${esc(text)}, change it"${off ? " disabled" : ""}>${esc(text)}</button>`;
    })
    .join("");
}

export function render(doors: string[], was: string, state: string, off = false): string {
  if (!valid(was) || !valid(state)) throw new Error(`no such call: ${was}, ${state}`);
  const b = bytes(state);
  const moved = changed(was, state);
  const n = moved.filter(Boolean).length;
  const door = state.split("/")[0];
  const rows = FIELDS.map(([name, at, size], r) => {
    const cells = b.slice(at, at + size).map((x, i) => (moved[at + i] ? `<mark>${hex(x)}</mark>` : `<i${x ? "" : ' class="z"'}>${hex(x)}</i>`)).join("");
    return `<div role="row"><span role="rowheader">${name}</span><span role="cell" class="hex">${cells}</span><span role="cell" class="says">${says(r, state)}</span></div>`;
  }).join("");
  return `<div class="doors" role="group" aria-label="Which call">${doors.map((d) => `<button type="button" data-door="${d}" aria-pressed="${d === door}"${off ? " disabled" : ""}>${DOORS[d].tab}</button>`).join("")}</div>
<p class="line was"><span>before</span><code>${esc(code(was))}</code></p>
<p class="line now"><span>now</span><code>${now(state, off)}</code></p>
<div class="record" role="table" aria-label="struct seccomp_data">${rows}</div>
<p class="count" aria-live="polite">${n === 0 ? "<b>No byte changed.</b> Whatever a filter answers to one call, it answers to the other." : `<b>${n} of 64 bytes changed.</b> A filter can tell these two calls apart.`}</p>`;
}
