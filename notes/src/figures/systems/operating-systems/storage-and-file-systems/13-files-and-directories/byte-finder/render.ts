// Markup for the byte finder: for each index, the way to one byte and a bar
// for the room the index takes.

import { count, esc } from "#lib/format.ts";
import { BLOCK, chain, extents, pointers, type Layout, type Way } from "./model.ts";

export const START = 5_000_000;
const WIDEST = 775; // blocks: the largest index any setting shows

function wayHtml(name: string, note: string, w: Way, b: number, most = false): string {
  const stops = w.stops.map((s) => `<li class="bf-stop${s.read ? " bf-read" : ""}"><span>${esc(s.what)}</span><b>${esc(s.entry)}</b></li>`).join("");
  const cost = w.reads === 0 ? "none to read" : `${most ? "up to " : ""}${count(w.reads)} to read`;
  return `<div class="bf-way"><p class="bf-name"><strong>${name}</strong> <span>${note}</span></p>
<ol class="bf-stops">${stops}<li class="bf-stop bf-data"><span>data</span><b>block ${count(b)}</b></li></ol>
<p class="bf-size"><i style="width:${((w.index / WIDEST) * 100).toFixed(2)}%"></i><span>${w.index === 1 ? "1 block" : `${count(w.index)} blocks`} of index, ${cost} for this byte</span></p></div>`;
}

export function waysHtml(byte: number, layout: Layout): string {
  const b = Math.floor(byte / BLOCK);
  return (
    wayHtml("FAT", "a chain", chain(b, layout), b, layout === "scattered" && b > 1) +
    wayHtml("ext2", "a tree of pointers", pointers(b), b) +
    wayHtml("ext4", "a tree of extents", extents(b, layout), b)
  );
}

export const whereHtml = (byte: number): string => `is byte ${count(byte % BLOCK)} of the file’s block ${count(Math.floor(byte / BLOCK))}.`;

export function render(): string {
  const layout = (value: Layout, text: string) => `<label class="bf-choice"><input type="radio" name="layout" value="${value}"${value === "run" ? " checked" : ""} disabled> ${text}</label>`;
  return `<p class="bf-ask"><label>Byte <input class="bf-byte" type="text" name="byte" inputmode="numeric" value="${count(START)}" size="13" maxlength="16" autocomplete="off" disabled></label> <span data-part="where" aria-live="polite">${whereHtml(START)}</span></p>
<fieldset class="bf-layout"><legend class="bf-legend">The 1 GiB file lies on the disk</legend>${layout("run", "in one run")}${layout("scattered", "with no two blocks together")}</fieldset>
<div class="bf-ways" data-part="ways">${waysHtml(START, "run")}</div>`;
}
