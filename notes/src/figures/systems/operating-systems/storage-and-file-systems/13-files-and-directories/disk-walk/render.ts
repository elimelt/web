// Markup for the disk walk: what is known of each name, the block to read
// next, the block just read, and the reads so far as a line over the disk.

import { esc } from "#lib/format.ts";
import { STEPS, known, remark, view, type Row, type Words } from "./model.ts";
import { readsOf } from "./disk.ts";

/** The figure opens on the whole walk, with nothing kept between reads. */
export const OPENING: readonly number[] = readsOf(STEPS);

const words = (w: Words): string =>
  w
    .map((x) => {
      if (typeof x === "string") return esc(x);
      if ("inode" in x) return `<b class="dw-inode">inode ${x.inode}</b>`;
      return x.to ? `<b class="dw-block">blocks ${x.block} to ${x.to}</b>` : `<b class="dw-block">block ${x.block}</b>`;
    })
    .join("");

const hex = (r: Row): string => {
  const two = r.hex.map((x) => x.toString(16).padStart(2, "0"));
  let out = "";
  let at = 0;
  for (const m of r.marks) {
    out += `${two.slice(at, m.from).join(" ")} <b class="dw-${m.is}">${two.slice(m.from, m.to).join(" ")}</b> `;
    at = m.to;
  }
  return `${out}${two.slice(at).join(" ")}${r.more ? ` ${r.more}` : ""}`.trim();
};

export function stepsHtml(reads: number[]): string {
  const k = known(reads);
  const now = k.found ? -1 : k.inode.lastIndexOf(true);
  return STEPS.map((s, i) => {
    const inode = k.inode[i] ? `inode ${s.inode}` : "inode ?";
    const block = k.block[i] ? `block ${s.block}` : "block ?";
    return `<li class="dw-step${i === now ? " dw-now" : ""}"><span class="dw-name">${esc(s.name)}</span><span class="${k.inode[i] ? "dw-inode" : "dw-unknown"}">${inode}</span><span class="${k.block[i] ? "dw-block" : "dw-unknown"}">${block}</span></li>`;
  }).join("");
}

export function blockHtml(n: number): string {
  const v = view(n);
  const rows = v.rows.map((r) => `<span class="dw-at">${r.at}</span><code>${hex(r)}</code><span class="dw-says">${words(r.says)}</span>`).join("");
  return `<p class="dw-title"><strong>Block ${n}</strong>, ${esc(v.title)}</p><div class="dw-rows">${rows}</div>`;
}

export const remarkHtml = (reads: number[]): string => words(remark(reads));

const HEIGHT = 112; // px, for blocks 0 to 100; a higher block sits on the bottom edge, whose label says so
const SHOWN = 30;
const LABELLED = 14;

/** The reads from left to right, each as deep as its block lies in the disk. */
export function trailHtml(reads: number[]): string {
  const skipped = Math.max(0, reads.length - SHOWN);
  const shown = reads.slice(skipped);
  const slots = Math.max(10, shown.length);
  const x = (i: number) => ((i + 0.5) / slots) * 100;
  const y = (n: number) => (Math.min(n, 100) / 100) * HEIGHT;
  const line = shown.map((n, i) => `${x(i).toFixed(2)},${y(n).toFixed(1)}`).join(" ");
  const points = shown
    .map((n, i) => {
      const label = shown.length <= LABELLED || i >= shown.length - 6 ? `<span>${n}</span>` : "";
      // A label beside a dot at the right edge would run off a phone's screen.
      const side = x(i) > 90 ? ' class="dw-left"' : "";
      return `<i${side} style="left:${x(i).toFixed(2)}%;top:${y(n).toFixed(1)}px">${label}</i>`;
    })
    .join("");
  return `<svg viewBox="0 0 100 ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="currentColor" points="${line}" /></svg><em>block 0</em><em>block 100 and beyond</em>${points}`;
}

export const trailLabel = (reads: number[]): string => `Blocks read so far, in order: ${reads.join(", ")}`;

export function render(): string {
  const reads = [...OPENING];
  return `<ol class="dw-steps" data-part="steps">${stepsHtml(reads)}</ol>
<form class="dw-form" data-part="form"><label class="dw-ask">Read block <input class="dw-input" name="n" type="text" inputmode="numeric" maxlength="4" size="4" autocomplete="off" disabled></label><button class="dw-button" type="submit" disabled>Read</button><button class="dw-button dw-again" type="button" name="again" disabled>Start from block 0</button></form>
<div class="dw-view" data-part="view" aria-live="polite">${blockHtml(reads.at(-1)!)}</div>
<p class="dw-remark" data-part="remark" aria-live="polite">${remarkHtml(reads)}</p>
<noscript><p class="dw-remark">Reading other blocks needs JavaScript.</p></noscript>
<div class="dw-trail" data-part="trail" role="img" aria-label="${trailLabel(reads)}">${trailHtml(reads)}</div>
<p class="dw-key">Each dot is one read. The horizontal axis is the order of the reads, and the vertical axis is the block number, with block 0 at the top.</p>`;
}
