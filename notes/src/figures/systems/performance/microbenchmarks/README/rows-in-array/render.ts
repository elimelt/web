// Markup for RowsInArray: a dot for every row, the open one and the wanted one.
import { count } from "#lib/format.ts";
import { CACHED, LARGEST, bank, rows, send, type Bank } from "./model.ts";

const STEP = 5;
const SIDE = 64 * STEP;
/** Rows are laid out in a rectangle that doubles in width, then in height. */
const across = (size: number) => 2 ** Math.ceil(size / 2);
const place = (b: Bank, row: number) => ({ x: ((row % across(b.size)) + 0.5) * STEP, y: (Math.floor(row / across(b.size)) + 0.5) * STEP });

export function start(): Bank {
  const b = bank(LARGEST);
  send(b, 1000);
  return b;
}

export const sizeName = (size: number): string => (size < 10 ? `${2 ** size} MB` : `${2 ** (size - 10)} GB`);

const RADIUS = { open: 4.2, next: 6 };
const WORDS = { open: "open", next: "wanted next" };
type Kind = keyof typeof RADIUS;

const ring = (kind: Kind, x: number, y: number) => `<circle class="ra-${kind}" cx="${x}" cy="${y}" r="${RADIUS[kind]}"/>`;

/** A word with a rim of paper under it, so that it stands clear of the dots. */
function word(kind: Kind, x: number, y: number): string {
  const left = x > SIDE * 0.7;
  const at = `x="${x + (left ? -10 : 10)}" y="${y + 4}" text-anchor="${left ? "end" : "start"}"`;
  return `<text class="ra-rim" aria-hidden="true" ${at}>${WORDS[kind]}</text><text ${at}>${WORDS[kind]}</text>`;
}

export function field(b: Bank): string {
  const w = across(b.size) * STEP;
  const h = (rows(b.size) / across(b.size)) * STEP;
  const [o, n] = [place(b, b.open), place(b, b.next)];
  let names: string;
  if (b.size < 8) {
    // The words would cover a small field, so they stand under it.
    names = ring("open", 5, h + 18) + word("open", 5, h + 18) + ring("next", 5, h + 36) + word("next", 5, h + 36);
  } else {
    const push = Math.abs(o.y - n.y) < 14 ? (o.y <= n.y ? 8 : -8) : 0;
    const inside = (y: number) => Math.min(SIDE - 6, Math.max(5, y));
    names = word("open", o.x, inside(o.y - push)) + word("next", n.x, inside(n.y + push));
  }
  return `<svg viewBox="-7 -7 ${SIDE + 14} ${SIDE + 14}" role="img" aria-label="${count(rows(b.size))} rows, one of them open">
<defs><pattern id="ra-dots" width="${STEP}" height="${STEP}" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.35"/></pattern></defs>
<path class="ra-frame" d="M-4 -4H${SIDE + 4}V${SIDE + 4}H-4Z"/>
<rect class="ra-rows" width="${w}" height="${h}" fill="url(#ra-dots)"/>
${ring("open", o.x, o.y)}${ring("next", n.x, n.y)}${names}</svg>`;
}

export function words(b: Bank): string {
  const n = rows(b.size);
  const cached = b.size <= CACHED;
  return `<p class="ra-size"><b>${sizeName(b.size)}</b> array, ${n === 1 ? "one row" : `${count(n)} rows`} in this bank</p>
<dl><div><dt>Loads sent to this bank</dt><dd>${count(b.loads)}</dd></div><div><dt>Found their row open</dt><dd>${count(b.hits)}</dd></div><div><dt>Chance</dt><dd>${n === 1 ? "always" : `1 in ${count(n)}`}</dd></div></dl>
<p class="ra-note">${cached ? "The L3 cache holds this whole array, so these loads would never get as far as the bank." : "&nbsp;"}</p>`;
}

export function render(): string {
  const b = start();
  const share = +(((CACHED + 0.5) / LARGEST) * 100).toFixed(1);
  return `<div class="ra-two"><div class="ra-field" data-part="field">${field(b)}</div>
<div class="ra-side"><div data-part="words" aria-live="polite">${words(b)}</div>
<button type="button" name="send" disabled>Send 4,096 loads</button>
<label for="ra-size">Size of the array</label>
<input id="ra-size" type="range" name="size" min="0" max="${LARGEST}" step="1" value="${LARGEST}" aria-valuetext="${sizeName(LARGEST)}" disabled>
<div class="ra-scale" style="--l3:${share}%" aria-hidden="true"><span>1 MB</span><span class="ra-l3">fits in the L3</span><span>4 GB</span></div></div></div>
<p class="ra-key">Every dot is one row of 4 KB. Counted with random numbers, for an array spread evenly over 256 banks.</p>`;
}
