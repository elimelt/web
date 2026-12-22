// Markup for the inode map figure. A strip of disk blocks holds one file; the
// reader places its blocks, and the two indexes ext4 supports are built from
// that layout: the ext2/ext3 block map (12 direct pointers, then a single
// indirect block) and the ext4 extent list (four entries in the inode, then a
// leaf block). The build renders a starting layout with the controls disabled;
// the client redraws the same parts from these functions.

import {
  blockMapFrom,
  blockMapMetaBlocks,
  bytes,
  DIRECT,
  EXTENTS_IN_INODE,
  extentsFrom,
  extentsPerBlock,
  extentTree,
  int,
  pointersPerBlock,
  scaledExtents,
  type Extent,
} from "./model";

/** Blocks in the strip, and the physical number of the first one. */
export const DISK = 48;
export const BASE = 100;
export const BS = 4096;
/** The comparison at scale: a 1 GiB file of 4 KiB blocks. */
export const SCALE_BLOCKS = 262144;
/** The starting layout: three runs, 22 blocks. */
export const START = [2, 3, 4, 5, 6, 7, 8, 9, 13, 14, 15, 16, 17, 18, 19, 20, 21, 26, 27, 28, 29, 30];

/** The file's physical blocks in logical order (disk order), from the strip's on/off cells. */
export const layout = (on: readonly boolean[]): number[] => on.flatMap((v, i) => (v ? [BASE + i] : []));

const plural = (n: number, word: string): string => `${int(n)} ${word}${n === 1 ? "" : "s"}`;

/** Run number (0-based) of each physical block in the file, for colouring runs alternately. */
function runOf(extents: Extent[]): Map<number, number> {
  const m = new Map<number, number>();
  extents.forEach((e, r) => {
    for (let i = 0; i < e.len; i++) m.set(e.phys + i, r);
  });
  return m;
}

export function diskHtml(on: readonly boolean[], disabled = false): string {
  const phys = layout(on);
  const runs = runOf(extentsFrom(phys));
  const logical = new Map(phys.map((b, k) => [b, k]));
  const cells = on
    .map((v, i) => {
      const b = BASE + i;
      const k = logical.get(b);
      const label = v ? `Disk block ${b}, logical block ${k} of the file` : `Disk block ${b}, free`;
      const run = v ? ` im-r${runs.get(b)! % 2}` : "";
      return `<button type="button" class="im-blk${run}" data-i="${i}" data-phys="${b}" aria-pressed="${v}" aria-label="${label}"${disabled ? " disabled" : ""}>${v ? k : ""}</button>`;
    })
    .join("");
  return cells;
}

const slot = (cls: string, text: string, phys: number | null, title: string): string =>
  `<span class="im-cell ${cls}"${phys === null ? "" : ` data-phys="${phys}"`} title="${title}">${text}</span>`;

export function blockMapHtml(on: readonly boolean[]): string {
  const phys = layout(on);
  const runs = runOf(extentsFrom(phys));
  const bm = blockMapFrom(phys, BS);
  const rc = (b: number) => `im-r${runs.get(b)! % 2}`;
  const inode = [
    ...bm.direct.map((b, i) => (b === null ? slot("im-empty", "", null, `i_block[${i}], unused`) : slot(rc(b), String(b), b, `i_block[${i}]: logical block ${i}`))),
    bm.single.length ? slot("im-ptr", "IND", null, "i_block[12]: the single indirect block") : slot("im-empty", "", null, "i_block[12], unused"),
    slot("im-empty", "", null, "i_block[13], double indirect, unused"),
    slot("im-empty", "", null, "i_block[14], triple indirect, unused"),
  ].join("");
  const per = pointersPerBlock(BS);
  const ind = bm.single.length
    ? `<div class="im-blockbox"><div class="im-boxhead">Single indirect block <small>4 KiB, ${int(bm.single.length)} of ${int(per)} entries used</small></div><div class="im-cells">${bm.single
        .map((b, j) => slot(rc(b), String(b), b, `entry ${j}: logical block ${DIRECT + j}`))
        .join("")}</div></div>`
    : "";
  return `<div class="im-blockbox im-inode"><div class="im-boxhead">Inode, <code>i_block</code> <small>15 pointers of 4 bytes</small></div><div class="im-cells im-slots">${inode}</div></div>${ind}`;
}

export function extentsHtml(on: readonly boolean[]): string {
  const ex = extentsFrom(layout(on));
  const entry = (e: Extent, r: number) => {
    const span = e.len === 1 ? `${e.logical}` : `${e.logical}–${e.logical + e.len - 1}`;
    return `<span class="im-cell im-ext im-r${r % 2}" data-p0="${e.phys}" data-p1="${e.phys + e.len - 1}" title="logical ${span}, ${plural(e.len, "block")} starting at disk block ${e.phys}">${span} <span class="im-to">→</span> ${e.phys}</span>`;
  };
  const head = `<span class="im-cell im-hdr" title="12-byte extent header">hdr</span>`;
  if (ex.length <= EXTENTS_IN_INODE) {
    const empty = Array.from({ length: EXTENTS_IN_INODE - ex.length }, () => `<span class="im-cell im-ext im-empty"></span>`).join("");
    return `<div class="im-blockbox im-inode"><div class="im-boxhead">Inode, <code>i_block</code> <small>header and 4 entries of 12 bytes</small></div><div class="im-cells im-exts">${head}${ex.map(entry).join("")}${empty}</div></div>`;
  }
  const idx = `<span class="im-cell im-ext im-ptr" title="index entry: points at the leaf block">index → leaf</span>`;
  const empty = Array.from({ length: EXTENTS_IN_INODE - 1 }, () => `<span class="im-cell im-ext im-empty"></span>`).join("");
  return `<div class="im-blockbox im-inode"><div class="im-boxhead">Inode, <code>i_block</code> <small>${plural(ex.length, "run")} do not fit in 4 entries</small></div><div class="im-cells im-exts">${head}${idx}${empty}</div></div>
<div class="im-blockbox"><div class="im-boxhead">Extent leaf block <small>4 KiB, ${int(ex.length)} of ${int(extentsPerBlock(BS))} entries used</small></div><div class="im-cells im-exts">${head}${ex.map(entry).join("")}</div></div>`;
}

export interface Costs {
  blocks: number;
  runs: number;
  bmBytes: number;
  bmBlocks: number;
  exBytes: number;
  exBlocks: number;
}

export function costs(on: readonly boolean[]): Costs {
  const phys = layout(on);
  const runs = extentsFrom(phys).length;
  return {
    blocks: phys.length,
    runs,
    bmBytes: 4 * phys.length,
    bmBlocks: blockMapMetaBlocks(phys.length, BS),
    exBytes: 12 * runs,
    exBlocks: extentTree(runs, BS).blocks,
  };
}

const mark = (a: number, b: number) => (a < b ? ' class="im-less"' : "");

export function tableHtml(on: readonly boolean[]): string {
  const c = costs(on);
  return `<table class="im-table"><thead><tr><th>Index</th><th>Entries</th><th>Entry bytes</th><th>Blocks outside the inode</th></tr></thead><tbody>
<tr><td><i class="im-key im-kbm"></i>Block map</td><td>${plural(c.blocks, "pointer")}</td><td${mark(c.bmBytes, c.exBytes)}>${int(c.bmBytes)} B</td><td${mark(c.bmBlocks, c.exBlocks)}>${c.bmBlocks}</td></tr>
<tr><td><i class="im-key im-kex"></i>Extents</td><td>${plural(c.runs, "extent")}</td><td${mark(c.exBytes, c.bmBytes)}>${int(c.exBytes)} B</td><td${mark(c.exBlocks, c.bmBlocks)}>${c.exBlocks}</td></tr>
</tbody></table>`;
}

export function summary(on: readonly boolean[]): string {
  const c = costs(on);
  if (c.blocks === 0) return "The file is empty. Place blocks on the disk strip to build it.";
  return `The file is ${plural(c.blocks, "block")} (${bytes(c.blocks * BS)}) in ${plural(c.runs, "run")} of contiguous blocks. Its logical blocks are numbered in disk order.`;
}

export function scaleHtml(on: readonly boolean[]): string {
  const c = costs(on);
  if (c.blocks === 0) return "";
  const n = scaledExtents(c.blocks, c.runs, SCALE_BLOCKS);
  const bm = blockMapMetaBlocks(SCALE_BLOCKS, BS);
  const ex = extentTree(n, BS).blocks;
  const breaks = c.blocks > 1 ? `${c.runs - 1} of ${c.blocks - 1} block boundaries start a new run` : "a one-block file has no boundaries; taken as contiguous";
  const verdict = ex < bm ? "the extents are smaller" : ex > bm ? "the block map is smaller" : "they are equal";
  return `At 1 GiB (${int(SCALE_BLOCKS)} blocks) with the same break rate (${breaks}): the block map needs <b>${int(bm)}</b> pointer blocks, and about ${plural(n, "extent")} need <b>${int(ex)}</b> tree blocks, so ${verdict}.`;
}

export function initialOn(): boolean[] {
  const on = new Array<boolean>(DISK).fill(false);
  for (const i of START) on[i] = true;
  return on;
}

export function render(_props: Record<string, unknown> = {}): string {
  const on = initialOn();
  return `<figure class="im" aria-label="One file's blocks on disk and the block map and extent tree that index them">
<div class="im-diskhead"><span>Disk blocks ${BASE} to ${BASE + DISK - 1}: click or drag to place the file's blocks</span><button type="button" name="clear" disabled>Clear</button></div>
<div class="im-disk" data-part="disk" role="group" aria-label="Disk blocks">${diskHtml(on, true)}</div>
<p class="im-summary" data-part="summary" aria-live="polite">${summary(on)}</p>
<div class="im-two">
<section class="im-col"><h4><i class="im-key im-kbm"></i>Block map (ext2, ext3)</h4><div data-part="bm">${blockMapHtml(on)}</div></section>
<section class="im-col"><h4><i class="im-key im-kex"></i>Extents (ext4)</h4><div data-part="ex">${extentsHtml(on)}</div></section>
</div>
<div data-part="table">${tableHtml(on)}</div>
<p class="im-scale" data-part="scale">${scaleHtml(on)}</p>
<figcaption>Both indexes computed from the layout above, with 4 KiB blocks. Cell colours alternate between runs; numbers in the indexes are disk blocks. The block map stores one 4-byte pointer per block, the first 12 in the inode and the rest in a single indirect block of 1,024 entries. ext4 stores one 12-byte entry per run, four in the inode and the rest in a leaf block of 340. The last line applies the layout's rate of run breaks to a 1 GiB file.</figcaption>
</figure>`;
}
