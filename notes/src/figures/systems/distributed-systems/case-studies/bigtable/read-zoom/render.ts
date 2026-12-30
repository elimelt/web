// Markup for one read, each step a magnification of the last: the table cut
// into tablets, the tablet's files cut into blocks, one block and its cells.

import { count, esc } from "#lib/format.ts";
import { TABLETS, address, build, lowerBound, read, rowName, type Cell, type FileRead, type Read, type SSTable, type Tablet } from "../webtable/table.ts";

export const DEFAULT = "arxiv.org/abs/1706.03762";
export const SUGGEST = [DEFAULT, "raft.github.io/raft.pdf", "lamport.azurewebsites.net/pubs/paxos-simple.pdf", "www.nvidia.com/en-us/data-center/h100/", "man7.org/linux/man-pages/man2/fsync.2.html", "www.akkadia.org/drepper/cpumemory.pdf", "dataintensive.net/", "arxiv.org/abs/9999.99999"];

const table = build();

export interface State {
  typed: string;
  filters: boolean;
  /** The file whose block is shown; -1 lets the read choose. */
  open: number;
}

export const start = (): State => ({ typed: DEFAULT, filters: true, open: -1 });

const pct = (x: number): string => `${(x * 100).toFixed(2)}%`;

/** Where each block of a file begins and ends on the tablet's axis of rows. */
function spans(t: Tablet, f: SSTable): [number, number][] {
  const n = t.rows.length;
  const from = f.blocks.map((b) => lowerBound(t.rows, b.cells[0].row) / n);
  return from.map((x, i) => [x, i + 1 < from.length ? from[i + 1] : (lowerBound(t.rows, f.blocks[i].cells.at(-1)!.row) + 1) / n]);
}

const plural = (n: number, one: string): string => `${count(n)} ${one}${n === 1 ? "" : "s"}`;

function verdict(f: FileRead): string {
  if (f.why === "skipped") return "filter: not here";
  if (f.why === "past") return "row is past its end";
  return f.cells.length ? plural(f.cells.length, "cell") : "read for nothing";
}

/** The file whose block is worth showing: the asked-for one, else the one with most of the answer, else the first read. */
export function shown(r: Read, open: number): number {
  if (r.files[open]?.blocks.length) return open;
  const most = Math.max(...r.files.map((f) => f.cells.length));
  return r.files.findIndex((f) => (most ? f.cells.length === most : f.blocks.length));
}

function filesHtml(t: Tablet, r: Read, open: number): string {
  const n = t.rows.length;
  const at = lowerBound(t.rows, r.row);
  const line = `<u style="left:${pct(Math.min(at + 0.5, n - 0.2) / n)}"></u>`;
  const memory = t.memory.map((c) => `<b class="${c.row === r.row ? "bz-want" : ""}" style="left:${pct((lowerBound(t.rows, c.row) + 0.5) / n)}"></b>`).join("");
  const rows = t.files.map((f, i) => {
    const got = r.files[i];
    const blocks = spans(t, f)
      .map(([a, b], k) => `<i class="${got.blocks.includes(k) ? (got.cells.length ? "bz-read" : "bz-read bz-vain") : ""}" style="left:${pct(a)};width:calc(${pct(b - a)} - 2px)"></i>`)
      .join("");
    const name = got.blocks.length
      ? `<span><button type="button" data-file="${i}" aria-pressed="${i === open}" aria-label="Show what was read from ${f.name}">${f.name}</button></span>`
      : `<span>${f.name}</span>`;
    return `<div class="bz-file">${name}<span class="bz-track">${blocks}${line}</span><em>${verdict(got)}</em></div>`;
  });
  const inMemory = r.memory.length ? plural(r.memory.length, "cell") : "nothing";
  return `<div class="bz-file"><span>memory</span><span class="bz-track bz-memory">${memory}${line}</span><em>${inMemory}</em></div>${rows.join("")}`;
}

/** The last part of a note's name, and for an index the folder too, since there are many. */
export const short = (note: string): string => note.split("/").slice(note.endsWith("/index") ? -2 : -1).join("/");

const cellHtml = (c: Cell, i: number, all: readonly Cell[], row: string): string =>
  `<li class="${c.row === row ? "bz-hit" : ""}${c.row === all[i - 1]?.row ? " bz-same" : ""}"><code>${esc(c.row)}</code><small>${esc(short(c.note))}</small><span>${esc(c.words)}</span></li>`;

function blockHtml(t: Tablet, r: Read, open: number): string {
  if (open < 0) return `<p class="bz-head">The answer came from memory alone.</p>`;
  const got = r.files[open];
  const f = t.files[open];
  const cells = got.blocks.flatMap((b) => f.blocks[b].cells);
  const bytes = got.blocks.reduce((n, b) => n + f.blocks[b].bytes, 0);
  const wanted = got.cells.reduce((n, c) => n + c.bytes, 0);
  const what = got.blocks.length > 1 ? `Blocks ${got.blocks.map((b) => b + 1).join(" and ")}` : `Block ${got.blocks[0] + 1}`;
  return `<p class="bz-head">${what} of ${f.name}: <b>${count(bytes)}</b> bytes fetched, <b>${count(wanted)}</b> about this page</p><ol class="bz-cells">${cells.map((c, i) => cellHtml(c, i, cells, r.row)).join("")}</ol>`;
}

const shape = (left: number): string =>
  `<svg class="bz-fan" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M${left * 100} 0 L${(left + 1 / TABLETS) * 100} 0 L100 10 L0 10Z"/></svg>`;

export function bodyHtml(s: State): string {
  const row = rowName(s.typed);
  if (!row) return `<p class="bz-head">Type a web address.</p>`;
  const r = read(table, row, s.filters);
  const t = table[r.tablet];
  const open = shown(r, s.open);
  const strip = table.map((_, i) => `<i class="${i === r.tablet ? "bz-on" : ""}" style="left:${pct(i / TABLETS)}">${i + 1}</i>`).join("");
  const from = r.tablet ? table[r.tablet - 1].end : null;
  const sum = r.cells.length
    ? `<b>${plural(r.cells.length, "link")}</b> to <span class="bz-addr">${esc(address(row))}</span>`
    : `No note links to <span class="bz-addr">${esc(address(row))}</span>`;
  return `<p class="bz-row"><span>Row</span> <code>${esc(row)}</code></p>
<div class="bz-strip" role="img" aria-label="The row lies in tablet ${r.tablet + 1} of ${TABLETS}">${strip}</div>
${shape(r.tablet / TABLETS)}
<div class="bz-tablet"><p class="bz-range"><span>Tablet ${r.tablet + 1}</span>${from ? ` after <code>${esc(from)}</code>` : " from the start"}${t.end ? ` up to <code>${esc(t.end)}</code>` : " to the end"}</p>
${filesHtml(t, r, open)}</div>
<p class="bz-sum" aria-live="polite">${sum}. ${plural(r.blocks, "block")} fetched${r.blocks ? `: <b>${count(r.bytes)}</b> bytes, <b>${count(r.wanted)}</b> of them about this page` : ""}.</p>
<div class="bz-block">${blockHtml(t, r, open)}</div>`;
}

export function render(): string {
  const s = start();
  return `<p class="bz-ask"><label for="bz-address">Who links to</label> <input id="bz-address" type="text" name="address" value="${DEFAULT}" list="bz-pages" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="300" disabled></p>
<datalist id="bz-pages">${SUGGEST.map((d) => `<option value="${d}"></option>`).join("")}</datalist>
<label class="bz-check"><input type="checkbox" name="filters" checked disabled> ask each file's Bloom filter first</label>
<div data-part="body">${bodyHtml(s)}</div>`;
}
