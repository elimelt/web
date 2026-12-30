import { count } from "#lib/format.ts";
import { REQUEST, USED, outcome } from "./model.ts";

const NEED = REQUEST + 16;
/** Blocks in use are lettered in address order. */
const letter = (asked: number) => "ABCDE"[USED.indexOf(asked)];

export function strip(freed: number | null): string {
  const o = outcome(freed);
  return o.pieces
    .map((p) => {
      const words = p.kind === "free" ? count(p.bytes) : p.kind === "new" ? `new: ${count(p.asked)}` : letter(p.asked);
      const label = p.bytes < 2500 && p.kind === "free" ? "" : words;
      return `<i class="hg-${p.kind}" style="flex-grow:${p.bytes}"${p.kind === "used" ? ` data-size="${p.asked}"` : ""}>${label}</i>`;
    })
    .join("");
}

export function verdict(freed: number | null): string {
  const o = outcome(freed);
  const holes = `Before the call, ${count(o.free)} bytes are free, the largest piece is ${count(o.largest)}, and the call needs ${count(NEED)}`;
  return o.sbrk
    ? `${holes}. <b>It calls <code>sbrk(${o.sbrk})</code>.</b>`
    : `${holes}. <b>No <code>sbrk</code>:</b> the new block is cut from that piece.`;
}

export function render(): string {
  const choice = (value: string, words: string, on: boolean) =>
    `<label><input type="radio" name="freed" value="${value}"${on ? " checked" : ""} disabled> ${words}</label>`;
  return [
    `<fieldset class="hg-pick"><legend>Before <code>malloc(${REQUEST})</code>, free</legend>`,
    choice("", "nothing", true),
    ...USED.map((n) => choice(String(n), `<b>${letter(n)}</b> ${count(n)}`, false)),
    `</fieldset>`,
    `<div class="hg-strip" data-part="strip" aria-hidden="true">${strip(null)}</div>`,
    `<p class="hg-ends" aria-hidden="true"><span>start of the heap</span><span>break</span></p>`,
    `<p class="hg-verdict" data-part="verdict" aria-live="polite">${verdict(null)}</p>`,
    `<p class="hg-key">A 64 KiB heap, run through a port of <code>umalloc.c</code>. Grey blocks are in use, dashed ones are free. Sizes of free pieces include their 16-byte header.</p>`,
  ].join("");
}
