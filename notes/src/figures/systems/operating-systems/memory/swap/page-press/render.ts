// Markup for one page of memory: its bytes as text, the ones LZ4 can copy from
// earlier in the page set pale, and under it what is left to keep.

import { esc } from "#lib/format.ts";
import { PAGE, type Packed, press, slotFor, store, taken } from "./model.ts";
import { PAGES } from "./pages.ts";

export const FIRST = "python";
export const KINDS: [string, string][] = [
  ["python", "Python objects"],
  ["javascript", "JavaScript objects"],
  ["database", "database in memory"],
  ["compiler", "C++ compiler"],
  ["source", "source text"],
  ["numbers", "random floats"],
  ["zipped", "a compressed file"],
  ["yours", "your own text"],
];

export const TEXT = `{"user": "ida", "id": "7f3a9c1e", "seen": 1767051412, "tags": ["admin", "ops"]}
{"user": "raj", "id": "b08d44f2", "seen": 1767051577, "tags": []}
{"user": "cho", "id": "19ce7a60", "seen": 1767051602, "tags": ["ops"]}
{"user": "dee", "id": "e5521bd9", "seen": 1767051630, "tags": ["admin"]}`;

/** One page with the text at its start, zeros behind. */
export function pageOf(text: string): Uint8Array {
  const page = new Uint8Array(PAGE);
  page.set(new TextEncoder().encode(text).subarray(0, PAGE));
  return page;
}

export const bytes = (kind: string): Uint8Array => Uint8Array.from(atob(PAGES[kind] ?? PAGES[FIRST]), (c) => c.charCodeAt(0));

/** Bytes that are no letters are drawn as dots, so that every byte is one place wide. */
const shown = (page: Uint8Array, at: number, length: number): string => {
  let s = "";
  for (let i = at; i < at + length; i++) s += page[i] >= 33 && page[i] < 127 ? String.fromCharCode(page[i]) : page[i] === 32 ? "\u00a0" : "·";
  return esc(s);
};

export function pageHtml(page: Uint8Array, packed: Packed | null): string {
  if (!packed) return `<s>${shown(page, 0, PAGE)}</s>`;
  return packed.pieces.map((p) => (p.from === undefined ? `<b>${shown(page, p.at, p.length)}</b>` : `<s>${shown(page, p.at, p.length)}</s>`)).join("");
}

const n = (v: number): string => Math.round(v).toLocaleString("en-US");

export function keptHtml(packed: Packed | null): string {
  if (!packed) return `<div class="pp-scale" aria-hidden="true"></div><p><b>Nothing to store.</b> The page is one word repeated. zram records only the word, and for a page of zeros the kernel only sets a bit in the swap table.</p>`;
  const takes = taken(packed.size);
  const slot = slotFor(packed.size);
  const whole = takes === PAGE;
  const bar = `<div class="pp-scale" aria-hidden="true"><i class="pp-slot" style="width:${(100 * takes) / PAGE}%"></i><i class="pp-need" style="width:${Math.min(100, (100 * packed.size) / PAGE)}%"></i></div>`;
  const need = packed.size > PAGE ? `LZ4 makes it <b>${n(packed.size - PAGE)} bytes longer</b>.` : `LZ4 needs <b>${n(packed.size)} bytes</b> for the 4,096.`;
  const tail = whole
    ? ` No space smaller than a page can hold that. The page is stored uncompressed, and <b class="pp-bad">no memory is saved</b>.`
    : ` It is stored in a space of ${n(slot.size)}, ${slot.slots} of which share ${slot.pages === 1 ? "one page" : `${slot.pages} pages`}. <b class="pp-good">Saved: ${n(PAGE - takes)} bytes.</b>`;
  return `${bar}<p>${need}${tail}</p>`;
}

export function render(): string {
  const page = bytes(FIRST);
  const packed = store(page);
  const kinds = KINDS.map(([k, name]) => `<label><input type="radio" name="kind" value="${k}"${k === FIRST ? " checked" : ""} disabled><span>${name}</span></label>`).join("");
  return `<fieldset class="pp-kinds"><legend>One page of memory from</legend>${kinds}</fieldset>
<label class="pp-own" data-part="own" hidden><span>Up to 4,096 bytes. The rest of the page stays zero.</span><textarea name="text" rows="5" spellcheck="false" autocomplete="off" disabled>${esc(TEXT)}</textarea></label>
<div class="pp-page" data-part="page" role="img" aria-label="The bytes of the page, those that repeat something earlier set pale">${pageHtml(page, packed)}</div>
<p class="pp-key"><span><b>marked</b>: has to be stored</span><span><s>pale</s>: copied from further up in the same page</span><span>·: a byte that is not a printable character</span></p>
<div class="pp-kept" data-part="kept" aria-live="polite">${keptHtml(packed)}</div>`;
}

/** What the box holds, pressed. */
export const pressed = (page: Uint8Array): Packed | null => store(page);
export { press };
