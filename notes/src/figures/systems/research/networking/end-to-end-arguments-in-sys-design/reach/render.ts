// Markup for the file's way from disk to disk, with a bracket beside the
// places that each check covers.

import { esc } from "#lib/format.ts";
import { KINDS, LINE, PLACES, SWAP, carry, type Kind, type Place, type Trip } from "./model.ts";

export const START: { place: Place; kinds: Kind[] } = { place: "gateway", kinds: ["cable"] };

const NAME: Record<Place, string> = {
  diskA: "Disk A",
  memA: "A’s memory",
  cable1: "Cable 1",
  gateway: "Gateway",
  cable2: "Cable 2",
  memB: "B’s memory",
  diskB: "Disk B",
};
const KIND: Record<Kind, string> = { cable: "each cable", host: "host to host", disk: "disk to disk" };
/** Height of a place, in rem. */
const ROW = 2.9;

const short = (sum: string): string => sum.slice(0, 4);

export function lineHtml(text: string): string {
  if (text === LINE) return esc(text);
  return `${esc(text.slice(0, SWAP))}<b>${esc(text.slice(SWAP, SWAP + 2))}</b>${esc(text.slice(SWAP + 2))}`;
}

export function pathHtml(t: Trip): string {
  // A stretch that is carried twice has both lines, the first above the second.
  const lines = t.seen
    .map((l) => `<code>${l.map((x, i) => `<span${l.length > 1 && !i ? ' class="er-first"' : ""}>${lineHtml(x)}${i ? "<i> again</i>" : ""}</span>`).join("")}</code>`)
    .join("");
  const column = (kind: Kind) =>
    t.verdicts
      .filter((v) => v.kind === kind)
      .map((v) => {
        const differs = v.start !== v.end;
        const over = `${NAME[PLACES[v.from]]}${v.from === v.to ? "" : ` to ${NAME[PLACES[v.to]]}`}`;
        const top = v.from * ROW + 0.25;
        const height = (v.to - v.from + 1) * ROW - 0.5;
        return `<div class="er-span${differs ? " er-caught" : ""}" style="top:${top.toFixed(2)}rem;height:${height.toFixed(2)}rem" role="img" aria-label="Check over ${over}: sum ${short(v.start)} at its start, ${short(v.end)} at its end, ${differs ? "they differ" : "the same"}"><span>${short(v.start)}</span><span>${differs ? "≠" : "="}${short(v.end)}</span></div>`;
      })
      .join("");
  return `<div class="er-lines">${lines}</div>${KINDS.map((k) => `<div class="er-column">${column(k)}</div>`).join("")}`;
}

export function outcomeHtml(t: Trip, place: Place, kinds: Kind[]): string {
  const holds = t.stored.slice(7, 11);
  if (t.caught) {
    const again =
      t.caught.kind === "disk"
        ? "The sums from disk to disk differ, and A sends the whole file again (lower lines)."
        : t.caught.kind === "host"
          ? "Host B detects that the sums differ, and A sends the packet again over both cables (lower lines)."
          : `${t.caught.from === 2 ? "The gateway" : "Host B"} detects that the sums differ, and only ${NAME[PLACES[t.caught.from]].toLowerCase()} carries the packet again (lower line).`;
    return `${again} Disk B ends up with ${holds}.`;
  }
  if (!kinds.length) return `Disk B holds ${holds}, and no check was made.`;
  const why = place === "diskA" && kinds.includes("disk") ? " The line on disk A was wrong before any sum was computed." : "";
  return `Disk B holds <b>${holds}</b>, and every check found its two sums equal.${why}`;
}

export function render(): string {
  const { place, kinds } = START;
  const t = carry(place, kinds);
  const checks = KINDS.map((k) => `<label class="er-column"><input type="checkbox" name="${k}"${kinds.includes(k) ? " checked" : ""} disabled><span>${KIND[k]}</span></label>`).join("");
  const places = PLACES.map((p) => `<label><input type="radio" name="place" value="${p}"${p === place ? " checked" : ""} disabled><span>${NAME[p]}</span></label>`).join("");
  return `<div class="er-head"><p>Swap two bytes in</p><div class="er-checks" role="group" aria-label="Compare sums over"><p>Compare sums over</p>${checks}</div></div>
<div class="er-path"><div class="er-places" role="radiogroup" aria-label="Swap two bytes in">${places}</div><div class="er-drawn" data-part="path">${pathHtml(t)}</div></div>
<p class="er-out" data-part="out" aria-live="polite">${outcomeHtml(t, place, kinds)}</p>`;
}
