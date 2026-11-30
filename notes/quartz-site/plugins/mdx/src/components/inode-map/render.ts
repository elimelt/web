// Markup for the inode map figure. Two presets share the model:
//   blockmap: pick a byte offset and see the path from the inode's 15 slots
//             through indirect blocks to the data block;
//   extents:  pick a file size and how fragmented it is, and compare the
//             pointer metadata of the block map with that of an extent tree.
// The build renders the starting state with the controls disabled; the client
// redraws the same parts from these functions.

import {
  blockMapCapacity,
  blockMapMetaBlocks,
  blockPath,
  bytes,
  DIRECT,
  EXTENT_MAX_LEN,
  extentTree,
  int,
  levelStarts,
  minExtents,
  pointersPerBlock,
} from "./model";

export type Mode = "blockmap" | "extents";
export const BLOCK_SIZES = [1024, 4096] as const;

export interface State {
  mode: Mode;
  /** blockmap: slider position; moving the slider sets off to 2^(v/4) bytes. */
  v: number;
  /** blockmap: the byte offset shown (exact when it comes from the note). */
  off: number;
  bs: number;
  /** extents: file size is 2^(s/4) bytes. */
  s: number;
  /** extents: 0 = as few extents as possible, 100 = one extent per block. */
  frag: number;
}

const LEVEL_NAME = ["direct", "single indirect", "double indirect", "triple indirect"];
const SLOT_NAME = (slot: number): string => (slot < DIRECT ? String(slot) : ["IND", "DIND", "TIND"][slot - DIRECT]);

export const V_MIN = 40; // 1 KiB
export const offsetOf = (v: number): number => Math.floor(2 ** (v / 4));
export const vOf = (off: number): number => (off <= 1 ? 0 : 4 * Math.log2(off));
/** Largest slider position whose offset the block map can still reach. */
export const maxV = (bs: number): number => {
  const cap = blockMapCapacity(bs) * bs;
  let v = Math.floor(4 * Math.log2(cap));
  while (offsetOf(v) >= cap) v--;
  return v;
};
export const S_MIN = 48; // 4 KiB
export const S_MAX = 176; // 16 TiB, the largest ext4 file with 4 KiB blocks
export const EXT_BS = 4096;
export const sizeOf = (s: number): number => 2 ** (s / 4);
export const fileBlocks = (s: number): number => Math.max(1, Math.ceil(sizeOf(s) / EXT_BS));
export function extentsOf(s: number, frag: number): number {
  const lo = minExtents(fileBlocks(s));
  const hi = fileBlocks(s);
  return Math.max(lo, Math.min(hi, Math.round(lo * (hi / lo) ** (frag / 100))));
}

// ---- block map preset ---------------------------------------------------

// A strip across the offset axis (log scale, like the slider) coloured by the
// slot kind that covers each range, with a marker at the chosen offset.
export function stripSvg(st: State): string {
  const W = 600;
  const H = 34;
  const top = maxV(st.bs);
  const x = (v: number) => 4 + ((Math.min(top, Math.max(V_MIN, v)) - V_MIN) / (top - V_MIN)) * (W - 8);
  const vAt = vOf;
  const starts = levelStarts(st.bs).map((b) => b * st.bs);
  const ends = [...starts.slice(1), blockMapCapacity(st.bs) * st.bs];
  const out = [`<svg viewBox="0 0 ${W} ${H}" class="im-strip" style="aspect-ratio: ${W} / ${H}" role="img" aria-label="Offset ranges served by direct, single, double and triple indirect pointers">`];
  starts.forEach((a, i) => {
    const x0 = x(vAt(a));
    const x1 = x(vAt(ends[i]));
    out.push(`<rect class="im-l${i}" x="${x0.toFixed(1)}" y="4" width="${Math.max(1, x1 - x0).toFixed(1)}" height="16" rx="2"/>`);
    if (x1 - x0 > 44) out.push(`<text x="${((x0 + x1) / 2).toFixed(1)}" y="16" text-anchor="middle" class="im-strip-t">${i === 0 ? "direct" : ["single", "double", "triple"][i - 1]}</text>`);
  });
  const mx = x(vOf(st.off));
  out.push(`<path class="im-marker" d="M${mx.toFixed(1)} 1 V23 M${(mx - 4).toFixed(1)} 30 L${mx.toFixed(1)} 23 L${(mx + 4).toFixed(1)} 30 Z"/>`);
  out.push(`</svg>`);
  return out.join("");
}

export function slotsHtml(st: State): string {
  const p = blockPath(st.off, st.bs);
  const cells = Array.from({ length: 15 }, (_, i) => {
    const kind = i < DIRECT ? 0 : i - DIRECT + 1;
    const on = i === p.slot;
    return `<span class="im-slot im-l${kind}${on ? " im-on" : ""}" title="i_block[${i}]">${SLOT_NAME(i)}</span>`;
  }).join("");
  return `<div class="im-slots" aria-label="The inode's 15 block pointers">${cells}</div>`;
}

export function chainHtml(st: State): string {
  const p = blockPath(st.off, st.bs);
  const per = pointersPerBlock(st.bs);
  const steps: string[] = [`<span class="im-step im-inode"><b>inode</b><small>slot ${SLOT_NAME(p.slot)}</small></span>`];
  p.entries.forEach((e, k) => {
    const lvl = p.level - k; // pointers in this block lead `lvl - 1` more levels down
    const name = ["indirect", "double-indirect", "triple-indirect"][lvl - 1];
    steps.push(`<span class="im-step im-l${p.level}"><b>${name} block</b><small>entry ${int(e)} of ${int(per)}</small></span>`);
  });
  steps.push(`<span class="im-step im-data"><b>data block</b><small>byte ${int(p.within)}</small></span>`);
  const linked = steps.map((h, i) => (i === 0 ? h : `<span class="im-link"><span class="im-arrow" aria-hidden="true">→</span>${h}</span>`));
  return `<div class="im-chain">${linked.join("")}</div>`;
}

export function pathSummary(st: State): string {
  const off = st.off;
  const p = blockPath(off, st.bs);
  const reads = p.level;
  const what =
    reads === 0
      ? "The inode points straight at the data block, so no pointer block is read."
      : `Reaching it reads <b>${reads}</b> pointer block${reads > 1 ? "s" : ""} before the data block (each one a disk read unless it is cached).`;
  return `Byte <b>${int(off)}</b> (${bytes(off)}) is in logical block <b>${int(p.logical)}</b>, reached through the <b>${LEVEL_NAME[p.level]}</b> ${p.level === 0 ? `pointer in slot ${p.slot}` : "pointer"}. ${what}`;
}

export function rangesHtml(st: State): string {
  const s = levelStarts(st.bs);
  const cap = blockMapCapacity(st.bs);
  const ends = [...s.slice(1), cap];
  const rows = s
    .map((a, i) => `<tr class="${i === blockPath(st.off, st.bs).level ? "im-row-on" : ""}"><td><i class="im-key im-l${i}"></i>${LEVEL_NAME[i]}</td><td>${int(a)} to ${int(ends[i] - 1)}</td><td>${bytes(ends[i] * st.bs)}</td></tr>`)
    .join("");
  return `<table class="im-table"><thead><tr><th>Pointer</th><th>Logical blocks</th><th>Reach</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function blockmapFigure(st: State): string {
  const sizes = BLOCK_SIZES.map(
    (b) => `<button type="button" name="bs-${b}" aria-pressed="${b === st.bs}" disabled>${b / 1024} KiB blocks</button>`,
  ).join("");
  return `<figure class="im" data-mode="blockmap" data-off="${st.off}">
<div class="im-controls">
<label class="im-slider"><span>Byte offset in the file <output name="off-out">${bytes(st.off)}</output></span><input type="range" name="v" min="${V_MIN}" max="${maxV(st.bs)}" step="1" value="${st.v}" disabled></label>
<div class="im-sizes" role="group" aria-label="Block size">${sizes}</div>
</div>
<div class="im-plot" data-part="strip">${stripSvg(st)}</div>
<div data-part="slots">${slotsHtml(st)}</div>
<div data-part="chain">${chainHtml(st)}</div>
<p class="im-summary" data-part="summary" aria-live="polite">${pathSummary(st)}</p>
<div data-part="ranges">${rangesHtml(st)}</div>
<figcaption>The ext2/ext3 block map, computed for the chosen offset. The inode holds 15 four-byte block numbers: 12 direct pointers, then one single, one double and one triple indirect pointer. A pointer block holds block size ÷ 4 entries. The slider is logarithmic; the strip above it shows which pointer serves each range of offsets.</figcaption>
</figure>`;
}

// ---- extents preset -------------------------------------------------------

export function compareHtml(st: State): string {
  const blocks = fileBlocks(st.s);
  const n = extentsOf(st.s, st.frag);
  const tree = extentTree(n, EXT_BS);
  const cap = blockMapCapacity(EXT_BS);
  const bmOk = blocks <= cap;
  const bm = bmOk ? blockMapMetaBlocks(blocks, EXT_BS) : NaN;
  const bmReads = bmOk ? blockPath((blocks - 1) * EXT_BS, EXT_BS).level : NaN;
  const avg = bytes((blocks / n) * EXT_BS);
  const rows = [
    `<tr><td><i class="im-key im-bm"></i>Block map</td><td>${bmOk ? int(bm) : "—"}</td><td>${bmOk ? bytes(bm * EXT_BS) : "file too large"}</td><td>${bmOk ? `up to ${bmReads}` : "—"}</td></tr>`,
    `<tr><td><i class="im-key im-ex"></i>Extents</td><td>${int(tree.blocks)}</td><td>${bytes(tree.blocks * EXT_BS)}</td><td>${tree.depth}</td></tr>`,
  ].join("");
  const bar = (v: number, cls: string, label: string) => {
    const top = Math.log2(1 + Math.max(bm || 0, tree.blocks, 1));
    const w = v > 0 ? Math.max(1.5, (Math.log2(1 + v) / Math.max(top, 1)) * 100) : 0;
    return `<div class="im-bar"><span class="im-bar-name">${label}</span><span class="im-bar-track"><span class="${cls}" style="width:${w.toFixed(1)}%"></span></span><span class="im-bar-v">${Number.isNaN(v) ? "—" : int(v)}</span></div>`;
  };
  const where =
    tree.depth === 0
      ? `All ${int(n)} fit in the inode itself (it holds four), so no tree block is needed.`
      : `They no longer fit in the inode's four slots, so they move to ${int(tree.leaves)} leaf block${tree.leaves > 1 ? "s" : ""} of up to 340 entries${tree.blocks > tree.leaves ? `, plus ${int(tree.blocks - tree.leaves)} index block${tree.blocks - tree.leaves > 1 ? "s" : ""}` : ""}; a lookup reads ${tree.depth} tree block${tree.depth > 1 ? "s" : ""}.`;
  return `<p class="im-summary">A ${bytes(sizeOf(st.s))} file is ${int(blocks)} blocks of 4 KiB, stored as <b>${int(n)}</b> extent${n > 1 ? "s" : ""} (runs of contiguous blocks; average run ${avg}). ${where}</p>
<div class="im-bars" aria-hidden="true">${bar(bm, "im-bm", "Block map")}${bar(tree.blocks, "im-ex", "Extents")}</div>
<table class="im-table"><thead><tr><th>Scheme</th><th>Pointer blocks</th><th>Size</th><th>Reads per lookup</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function extentsFigure(st: State): string {
  const n = extentsOf(st.s, st.frag);
  return `<figure class="im" data-mode="extents">
<div class="im-controls im-two">
<label class="im-slider"><span>File size <output name="size-out">${bytes(sizeOf(st.s))}</output></span><input type="range" name="s" min="${S_MIN}" max="${S_MAX}" step="1" value="${st.s}" disabled></label>
<label class="im-slider"><span>Extents (fragmentation) <output name="ext-out">${int(n)}</output></span><input type="range" name="frag" min="0" max="100" step="1" value="${st.frag}" disabled></label>
</div>
<div data-part="compare" aria-live="polite">${compareHtml(st)}</div>
<figcaption>Pointer metadata for one file with 4 KiB blocks, computed. The block map needs one pointer per block whatever the layout, so its cost grows with file size. An extent needs 12 bytes per run of up to ${int(EXTENT_MAX_LEN)} blocks (128 MiB), so its cost grows with the number of runs. At the left end of the second slider the file is as contiguous as extents allow; at the right end every block is its own extent. Bars use a log scale.</figcaption>
</figure>`;
}

// ---- entry ----------------------------------------------------------------

export interface Props {
  preset?: unknown;
  offset?: unknown;
  size?: unknown;
}

export function initial(props: Props): State {
  const mode: Mode = props.preset === "extents" ? "extents" : "blockmap";
  const raw = Number(props.offset ?? 5_000_000);
  const off = Number.isFinite(raw) && raw >= 1024 && raw < blockMapCapacity(4096) * 4096 ? Math.floor(raw) : 5_000_000;
  const v = Math.round(vOf(off));
  const size = Number(props.size ?? 2 ** 30);
  const s = Number.isFinite(size) && size > 0 ? Math.round(4 * Math.log2(size)) : 120;
  return { mode, v: Math.min(maxV(4096), Math.max(V_MIN, v)), off, bs: 4096, s: Math.min(S_MAX, Math.max(S_MIN, s)), frag: 0 };
}

export function render(props: Props = {}): string {
  const st = initial(props);
  return st.mode === "extents" ? extentsFigure(st) : blockmapFigure(st);
}

