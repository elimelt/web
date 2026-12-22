// Markup for the umalloc heap figure. The build renders the heap after a
// few allocations and a free, computed by the same port of umalloc.c the
// browser runs, with the controls disabled; the client redraws the heap,
// the log and the totals after every malloc and free.

import { esc } from "../../shared/format";
import { BASE, fmtAddr, fmtBytes, Heap, UNIT, type Log } from "./model";

export interface State {
  heap: Heap;
  /** Bytes requested for each allocated block, by header address. */
  asked: Map<number, number>;
  logs: Log[];
  /** Header address of the block the last operation produced. */
  last: number | null;
}

export const START: number[] = [12000, 20000, 12000];

export function initialState(): State {
  const s: State = { heap: new Heap(), asked: new Map(), logs: [], last: null };
  const got = START.map((n) => doMalloc(s, n));
  doFree(s, got[1]!);
  return s;
}

export function doMalloc(s: State, n: number): number | null {
  const l = s.heap.malloc(n);
  s.logs.push(l);
  if (l.addr !== null) {
    s.asked.set(l.addr - 1, n);
    s.last = l.addr - 1;
  } else s.last = null;
  return l.addr;
}

export function doFree(s: State, ap: number): void {
  s.asked.delete(ap - 1);
  s.logs.push(s.heap.free(ap));
  const fl = s.heap.freeList();
  // The block that now holds the freed memory.
  s.last = fl.find(([a, u]) => a <= ap - 1 && ap - 1 < a + u)?.[0] ?? null;
}

// ---- The heap.

const W = 640;
const X0 = 66;
const X1 = 596;
const BAR_Y = 92;
const BAR_H = 40;
export const H = 196;

export function heapSvg(s: State): string {
  const heap = s.heap;
  const total = heap.brk / UNIT;
  const blocks = heap.blocks();
  const parts: string[] = [];
  const baseX = 26;
  const baseY = BAR_Y + BAR_H / 2;
  parts.push(
    `<circle class="umh-base" cx="${baseX}" cy="${baseY}" r="9"/>`,
    `<text class="umh-small" x="${baseX}" y="${baseY + 26}" text-anchor="middle">base</text>`,
  );
  if (!total) {
    parts.push(`<text class="umh-lbl" x="${(X0 + X1) / 2}" y="${baseY + 5}" text-anchor="middle">empty heap: the break is at the heap start</text>`);
    return wrap(parts, s);
  }
  // Widths: proportional, with a floor so small blocks stay visible and clickable.
  const floor = total * 0.035;
  const weights = blocks.map((b) => Math.max(b.units, floor));
  const sum = weights.reduce((a, b) => a + b, 0);
  const xs: number[] = [];
  let x = X0;
  for (const w of weights) {
    xs.push(x);
    x += (w / sum) * (X1 - X0);
  }
  xs.push(X1);
  const center = new Map<number, number>();
  blocks.forEach((b, i) => center.set(b.addr, (xs[i] + xs[i + 1]) / 2));

  // sbrk boundaries, at the end of each sbrk'd region.
  let edge = 0;
  heap.sbrkCalls.forEach((bytes, k) => {
    edge += bytes / UNIT;
    const i = blocks.findIndex((b) => b.addr + b.units >= edge);
    const bx = i < 0 ? X1 : xs[i] + ((edge - blocks[i].addr) / blocks[i].units) * (xs[i + 1] - xs[i]);
    parts.push(
      `<line class="umh-sbrk" x1="${bx}" x2="${bx}" y1="${BAR_Y + BAR_H}" y2="${BAR_Y + BAR_H + 12}"/>`,
      `<text class="umh-small" x="${bx}" y="${BAR_Y + BAR_H + 26}" text-anchor="${k === heap.sbrkCalls.length - 1 ? "end" : "middle"}">${k === heap.sbrkCalls.length - 1 ? `break ${fmtBytes(heap.brk)}` : fmtBytes(edge * UNIT)}</text>`,
    );
  });
  parts.push(`<text class="umh-small" x="${X0}" y="${BAR_Y + BAR_H + 26}" text-anchor="start">0</text>`);

  blocks.forEach((b, i) => {
    const bx = xs[i];
    const bw = xs[i + 1] - xs[i];
    const bytes = b.units * UNIT;
    const asked = s.asked.get(b.addr);
    const label = b.free ? `free ${fmtBytes(bytes)}` : `${asked ?? bytes - UNIT} B`;
    const narrow = label.length * 7.2 > bw - 6;
    const tiny = label.length * 11 > bw - 4;
    const cls = ["umh-block", b.free ? "umh-free" : "umh-used", b.addr === s.last ? "umh-last" : ""].filter(Boolean).join(" ");
    const lbl = `<text class="umh-lbl${narrow ? " umh-lbl-hide" : tiny ? " umh-lbl-phone-hide" : ""}" x="${bx + bw / 2}" y="${BAR_Y + BAR_H / 2 + 4}" text-anchor="middle">${esc(label)}</text>`;
    if (b.free) {
      parts.push(
        `<g class="${cls}"><title>${esc(`Free block at ${fmtAddr(b.addr)}, ${b.units} units (${bytes} bytes)`)}</title><rect x="${bx + 1}" y="${BAR_Y}" width="${Math.max(1, bw - 2)}" height="${BAR_H}" rx="3"/>${lbl}</g>`,
      );
    } else {
      const aria = `Allocated block at ${fmtAddr(b.addr + 1)}, ${asked ?? bytes - UNIT} bytes requested, ${b.units} units with its header. Press Enter to free it.`;
      parts.push(
        `<g class="${cls}" data-addr="${b.addr + 1}" tabindex="0" role="button" aria-label="${esc(aria)}"><title>${esc(`free(${fmtAddr(b.addr + 1)})`)}</title><rect x="${bx + 1}" y="${BAR_Y}" width="${Math.max(1, bw - 2)}" height="${BAR_H}" rx="3"/><rect class="umh-hdr" x="${bx + 1}" y="${BAR_Y}" width="${Math.min(4, bw / 3)}" height="${BAR_H}"/>${lbl}</g>`,
      );
    }
  });

  // The circular free list, base first.
  const fl = heap.freeList();
  const chain = [BASE, ...fl.map(([a]) => a), BASE];
  const cx = (a: number, end: boolean) => (a === BASE ? (end ? baseX + 4 : baseX) : center.get(a)!);
  for (let k = 0; k + 1 < chain.length; k++) {
    const a = cx(chain[k], false);
    const b = cx(chain[k + 1], true);
    if (chain[k] === BASE && chain[k + 1] === BASE) {
      parts.push(`<path class="umh-arc" d="M${baseX - 6} ${baseY - 8} C ${baseX - 18} ${baseY - 40}, ${baseX + 18} ${baseY - 40}, ${baseX + 6} ${baseY - 8}"/>`);
      continue;
    }
    const y = chain[k] === BASE ? baseY - 10 : BAR_Y - 2;
    const y2 = chain[k + 1] === BASE ? baseY - 10 : BAR_Y - 2;
    const lift = Math.min(70, 22 + Math.abs(b - a) * 0.12);
    const top = Math.min(y, y2) - lift;
    parts.push(
      `<path class="umh-arc" d="M${a} ${y} C ${a} ${top}, ${b} ${top}, ${b} ${y2 - 4}"/>`,
      `<path class="umh-head" d="M${b - 4} ${y2 - 10} L${b} ${y2 - 2} L${b + 4} ${y2 - 10} z"/>`,
    );
  }
  // freep.
  if (heap.freep !== null) {
    const fx = heap.freep === BASE ? baseX : center.get(heap.freep) ?? baseX;
    const fy = heap.freep === BASE ? baseY + 32 : BAR_Y + BAR_H + 30;
    parts.push(
      `<text class="umh-freep" x="${fx}" y="${fy + 22}" text-anchor="middle">freep</text>`,
      `<path class="umh-head umh-freep-a" d="M${fx - 4} ${fy + 8} L${fx} ${fy} L${fx + 4} ${fy + 8} z"/>`,
    );
  }
  return wrap(parts, s);
}

const wrap = (parts: string[], s: State) =>
  `<svg class="umh-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(`The user heap from its start to the break at ${s.heap.brk} bytes. Allocated blocks are buttons; arcs above the heap link the free list.`)}">${parts.join("")}</svg>`;

// ---- The log and totals.

function describe(l: Log): string {
  if (l.kind === "free") {
    const merged = l.mergedNext && l.mergedPrev ? "merged with the free blocks on both sides" : l.mergedNext ? "merged with the next free block" : l.mergedPrev ? "merged with the previous free block" : "inserted into the free list in address order";
    return `<code>free(${fmtAddr(l.addr)})</code>: ${l.units} units ${merged}.`;
  }
  const call = `<code>malloc(${l.nbytes})</code>`;
  const search = `${l.nunits} units; first fit from <code>freep</code> examined ${l.visited.length} free block${l.visited.length === 1 ? "" : "s"}`;
  const grew = l.sbrk.length ? `, <b>called sbrk(${l.sbrk.join("), sbrk(")})</b>` : "";
  if (l.addr === null) return `${call} = 0: ${search}${grew}; sbrk failed (this simulation caps the heap at 512 KB).`;
  return `${call} = ${fmtAddr(l.addr)}: ${search}${grew}${l.split ? ", and split a block, taking its end" : ", and took a block that fit exactly"}.`;
}

export function logList(s: State): string {
  return s.logs
    .slice(-4)
    .reverse()
    .map((l, i) => `<li${i === 0 ? ' class="umh-now"' : ""}>${describe(l)}</li>`)
    .join("");
}

export function totals(s: State): string {
  const fl = s.heap.freeList();
  const free = fl.reduce((a, [, u]) => a + u * UNIT, 0);
  const largest = fl.reduce((a, [, u]) => Math.max(a, u * UNIT), 0);
  const used = [...s.heap.allocated.values()].reduce((a, u) => a + u * UNIT, 0);
  return [
    `<span><b>${s.heap.sbrkCalls.length}</b> sbrk call${s.heap.sbrkCalls.length === 1 ? "" : "s"}</span>`,
    `<span>heap <b>${fmtBytes(s.heap.brk)}</b></span>`,
    `<span>allocated <b>${fmtBytes(used)}</b></span>`,
    `<span>free <b>${fmtBytes(free)}</b> in ${fl.length} block${fl.length === 1 ? "" : "s"}, largest <b>${fmtBytes(largest)}</b></span>`,
  ].join("");
}

const CAPTION =
  "A simulation running a port of xv6's umalloc.c. Blocks are drawn roughly to scale, with a minimum width; each allocated block (blue) starts with a 16-byte header. Arcs link the circular free list from the static base node. Call malloc with any size (the quick buttons are byte counts), or click an allocated block (or focus it and press Enter) to free it.";

export function render(): string {
  const s = initialState();
  return [
    `<figure class="umalloc-heap">`,
    `<form class="umh-call" data-part="form"><code>malloc(</code><input type="number" name="bytes" min="0" max="200000" step="1" value="24000" aria-label="Bytes to allocate" disabled><code>)</code><button type="submit" name="run" disabled>Call</button>`,
    `<span class="umh-quick">${[100, 4000, 30000, 70000].map((n) => `<button type="button" name="quick" value="${n}" disabled>${n}</button>`).join("")}</span>`,
    `<button type="button" name="reset" class="umh-reset" disabled>Reset</button></form>`,
    `<div class="umh-heap" data-part="heap">${heapSvg(s)}</div>`,
    `<p class="umh-totals" data-part="totals">${totals(s)}</p>`,
    `<ul class="umh-log" data-part="log" aria-live="polite">${logList(s)}</ul>`,
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}
