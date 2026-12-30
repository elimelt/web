import { File, parse, type Step } from "./model.ts";

export const BLOCKS = 128;
export const MOST = 40;
export const OPENS = "0 1 2 3 4 5 6";

export interface Row extends Step { before: [number, number][] }
export interface Trace { rows: Row[]; fetched: number; asked: number; waits: number; wrong?: string; cut: boolean; next: number; mark: number }

/** Runs of neighbouring blocks, as [first, count]. */
export function runsOf(blocks: Iterable<number>): [number, number][] {
  const out: [number, number][] = [];
  for (const b of [...blocks].sort((a, z) => a - z)) {
    const last = out[out.length - 1];
    if (last && last[0] + last[1] === b) last[1]++;
    else out.push([b, 1]);
  }
  return out;
}

export function trace(text: string): Trace {
  const { reads, wrong } = parse(text, BLOCKS);
  const file = new File(BLOCKS);
  const rows = reads.slice(0, MOST).map((r) => {
    const before = runsOf(file.cache.keys());
    return { ...file.read(r.from, r.to), before };
  });
  const asked = new Set<number>();
  for (const { read } of rows) for (let i = read.from; i <= read.to; i++) asked.add(i);
  const last = rows[rows.length - 1]?.read.to ?? -1;
  // The mark that a reader who carries on would meet first.
  const marks = [...file.cache.values()].filter((f) => f.mark).map((f) => f.index).sort((a, z) => a - z);
  return {
    rows,
    fetched: file.cache.size,
    asked: asked.size,
    waits: rows.filter((r) => r.missing.length).length,
    wrong,
    cut: reads.length > MOST,
    next: last + 1 < BLOCKS ? last + 1 : -1,
    mark: marks.find((m) => m > last) ?? marks[0] ?? -1,
  };
}

const blocks = (n: number) => `${n} block${n === 1 ? "" : "s"}`;
const span = (cls: string, [from, n]: readonly [number, number]) => `<i class="${cls}" style="--from:${from};--n:${n}"></i>`;

export function outcome(r: Step): string {
  const got = r.fetches.reduce((n, f) => n + f.size, 0);
  if (r.missing.length) return `<b class="waits">waits</b>, disk sends ${got}`;
  return got ? `in memory, disk sends ${got} more` : "in memory";
}

export function rowsHtml(t: Trace): string {
  return t.rows
    .map((r) => {
      const { from, to } = r.read;
      const cached = r.before.map((b) => span("had", b)).join("");
      const now = r.fetches.map((f) => span("got", [f.start, f.size]) + (f.mark >= 0 ? span("mark", [f.mark, 1]) : "")).join("");
      const name = from === to ? `block ${from}` : `${from}-${to}`;
      return `<li><span class="name">${name}</span><span class="track" aria-hidden="true">${cached}${now}${span("read", [from, to - from + 1])}</span><span class="out">${outcome(r)}</span></li>`;
    })
    .join("");
}

export function sumHtml(t: Trace): string {
  if (t.wrong !== undefined) return `<strong>${t.wrong.replace(/[&<>]/g, "")}</strong> isn't a block from 0 to ${BLOCKS - 1}, or a range like 4-7.`;
  if (!t.rows.length) return "Type the blocks to read, for example 0 1 2.";
  const never = t.fetched - t.asked;
  const waits = t.waits === 1 ? "once" : t.waits === 0 ? "never" : `${t.waits} times`;
  return `The program read ${blocks(t.asked)} and waited ${waits}. The disk sent <strong>${t.fetched}</strong>${never ? `, ${never} of them not used yet` : ""}.${t.cut ? ` Only the first ${MOST} reads are drawn.` : ""}`;
}

export function render(): string {
  const t = trace(OPENS);
  const ticks = [0, 32, 64, 96, 128].map((b) => `<span style="--from:${b}">${b}</span>`).join("");
  return `<label class="ask">Blocks to read, in order <input type="text" data-part="reads" value="${OPENS}" spellcheck="false" autocomplete="off" inputmode="text" maxlength="400" disabled></label>
<div class="add"><button type="button" data-part="next" disabled>read the next block</button><button type="button" data-part="marked" disabled>read the marked block</button><button type="button" data-part="clear" disabled>clear</button></div>
<p class="swatches" aria-hidden="true"><span><i class="k read"></i>read</span><span><i class="k got"></i>fetched from the disk now</span><span><i class="k had"></i>in memory already</span><span><i class="k mark"></i>marked</span></p>
<ol data-part="rows">${rowsHtml(t)}</ol>
<div class="ticks" aria-hidden="true"><span></span><div>${ticks}</div><span></span></div>
<p class="sum" data-part="sum" aria-live="polite">${sumHtml(t)}</p>`;
}
