// Markup for the torn page figure. The build renders the whole figure for the
// starting tear; the client redraws the tiles, the log and the recovery
// readout from the same functions as the reader changes the tear.

import { esc } from "../../shared/format";
import { context, freeSectors, hexLsn, recover, SECTOR, SECTORS, sectorLabel, tupleCount, wrongTuples, type Context, type Mode, type Outcome } from "./model";

export interface State {
  mask: number;
  mode: Mode;
  fpw: boolean;
}

export const ctx: Context = context();
/** The write reached disk in order up to the middle of sector 6. */
export const START: State = { mask: 0x003f, mode: "pg", fpw: false };

const labels = Array.from({ length: SECTORS }, (_, s) => sectorLabel(ctx, s));
const fmt = (n: number) => n.toLocaleString("en-US");
const dis = (on: boolean) => (on ? " disabled" : "");

function ranges(mask: number): string {
  const out: string[] = [];
  let s = 0;
  while (s < SECTORS) {
    if (!(mask & (1 << s))) {
      s++;
      continue;
    }
    let e = s;
    while (e + 1 < SECTORS && mask & (1 << (e + 1))) e++;
    out.push(e === s ? `${s}` : `${s}–${e}`);
    s = e + 1;
  }
  return out.join(", ");
}

export function tiles(state: State, disabled: boolean): string {
  return Array.from({ length: SECTORS }, (_, s) => {
    const isNew = (state.mask >> s) & 1;
    const same = !((ctx.changed >> s) & 1);
    const status = same ? "same" : isNew ? "new" : "old";
    const label = `Sector ${s}, bytes ${fmt(s * SECTOR)} to ${fmt((s + 1) * SECTOR - 1)}, holds ${labels[s] === "header" ? "the page header and line pointers" : labels[s] === "free" ? "free space" : `accounts ${labels[s]}`}: ${isNew ? "new contents reached disk" : "old contents remain"}${same ? " (identical in both versions)" : ""}`;
    return `<button type="button" class="torn-page-fpw-tile" data-sector="${s}" data-status="${status}" aria-pressed="${isNew ? "true" : "false"}" aria-label="${esc(label)}"${dis(disabled)}><span class="torn-page-fpw-sn">${s}</span><span class="torn-page-fpw-sl">${esc(labels[s])}</span><span class="torn-page-fpw-ss">${status}</span></button>`;
  }).join("");
}

export function log(state: State, disabled: boolean): string {
  const modeButtons = `<div class="torn-page-fpw-modes" role="group" aria-label="Recovery scheme"><button type="button" name="pg" aria-pressed="${state.mode === "pg"}"${dis(disabled)}>PostgreSQL WAL</button><button type="button" name="sqlite" aria-pressed="${state.mode === "sqlite"}"${dis(disabled)}>SQLite journal</button></div>`;
  if (state.mode === "sqlite") {
    return (
      modeButtons +
      `<ol class="torn-page-fpw-wal">` +
      `<li><span class="torn-page-fpw-lsn">journal</span> header, nonce, page count</li>` +
      `<li class="torn-page-fpw-img"><span class="torn-page-fpw-lsn">journal</span> the page's original contents (${fmt(8192)} B), synced</li>` +
      `<li><span class="torn-page-fpw-lsn">db file</span> page written: torn by the crash</li>` +
      `<li class="torn-page-fpw-not"><span class="torn-page-fpw-lsn">db file</span> synced, journal deleted (commit): not reached</li>` +
      `</ol>`
    );
  }
  const [prune, a, b, commit] = ctx.recs;
  const fpw = `<label class="torn-page-fpw-fpw"><input type="checkbox" name="fpw"${state.fpw ? " checked" : ""}${dis(disabled)}> full-page image, ${fmt(ctx.fpi.bytes)} B</label>`;
  return (
    modeButtons +
    `<ol class="torn-page-fpw-wal">` +
    `<li class="torn-page-fpw-ck"><span class="torn-page-fpw-lsn">checkpoint</span> redo starts at ${hexLsn(prune.lsn)}</li>` +
    `<li${state.fpw ? ` class="torn-page-fpw-img"` : ""}><span class="torn-page-fpw-lsn">${hexLsn(prune.lsn)}</span> PRUNE blk 0, 9 dead${fpw}</li>` +
    `<li><span class="torn-page-fpw-lsn">${hexLsn(a.lsn)}</span> HOT_UPDATE acct 5, −10</li>` +
    `<li><span class="torn-page-fpw-lsn">${hexLsn(b.lsn)}</span> HOT_UPDATE acct 12, +10</li>` +
    `<li><span class="torn-page-fpw-lsn">${hexLsn(commit.lsn)}</span> COMMIT xid 1000</li>` +
    `</ol>`
  );
}

function verdict(o: Outcome): string {
  if (o.mode === "sqlite") {
    return `<p class="torn-page-fpw-verdict" data-tone="ok"><strong>Rolled back.</strong> The page matches the last committed version, which does not include the uncommitted transfer.</p>`;
  }
  if (o.stopped) {
    return `<p class="torn-page-fpw-verdict" data-tone="bad"><strong>Recovery fails.</strong> The page is neither the old version nor the new one, and its checksum does not match.</p>`;
  }
  if (o.matches) {
    const why = o.steps[0].text.includes("full-page image") ? "the image replaces whatever reached disk" : o.disk === "old" ? "no changed sector reached disk, and redo replays all three records" : "every changed sector reached disk, and redo skips all three records";
    return `<p class="torn-page-fpw-verdict" data-tone="ok"><strong>Recovered.</strong> The page matches the committed page: ${why}.</p>`;
  }
  return `<p class="torn-page-fpw-verdict" data-tone="bad"><strong>Wrong page.</strong> Recovery finished, but the page differs from the committed one.</p>`;
}

export function recovery(state: State): string {
  const o = recover(ctx, state.mask, state.mode, state.fpw);
  const steps = o.steps.map((s) => `<li data-tone="${s.tone}">${esc(s.text)}</li>`).join("");
  const free = freeSectors(o.expected);
  const cells = Array.from({ length: SECTORS }, (_, s) => {
    const st = (o.diff >> s) & 1 ? "bad" : (free >> s) & 1 ? "free" : "ok";
    return `<span class="torn-page-fpw-cell" data-st="${st}" title="Sector ${s}: ${st === "bad" ? "differs" : st === "free" ? "free space" : "matches"}"></span>`;
  }).join("");
  const wrong = wrongTuples(o.result, o.expected);
  const total = tupleCount(o.expected);
  const accts = [...new Set(wrong.map((w) => w.acct))].sort((x, y) => x - y).join(", ");
  const summary = o.matches
    ? o.stopped
      ? `With checksums off, redo would restore all ${total} tuples.`
      : `Recovered page: all ${total} tuples match.`
    : `${o.stopped ? "With checksums off, redo would finish, but" : "Recovered page:"} sectors ${ranges(o.diff)} and ${wrong.length} of ${total} tuples are wrong (accounts ${accts}).`;
  return (
    verdict(o) +
    `<ol class="torn-page-fpw-steps">${steps}</ol>` +
    `<div class="torn-page-fpw-result"><span class="torn-page-fpw-mini" role="img" aria-label="${esc(`Sectors that differ from the ${o.mode === "sqlite" ? "last committed" : "committed"} page: ${o.diff ? ranges(o.diff) : "none"}`)}">${cells}</span><span>${esc(summary)}</span></div>`
  );
}

export function render(_props: Record<string, unknown> = {}): string {
  const state = START;
  return [
    `<figure class="torn-page-fpw">`,
    `<div class="torn-page-fpw-top">`,
    `<div class="torn-page-fpw-disk">`,
    `<p class="torn-page-fpw-h">Block 0 on disk after the crash</p>`,
    `<div class="torn-page-fpw-grid" data-part="tiles" role="group" aria-label="The page's 16 sectors; press one to choose whether its new contents reached disk">${tiles(state, true)}</div>`,
    `<div class="torn-page-fpw-quick"><button type="button" name="none" disabled>None written</button><button type="button" name="all" disabled>All written</button><button type="button" name="random" disabled>Random tear</button></div>`,
    `</div>`,
    `<div class="torn-page-fpw-log" data-part="log">${log(state, true)}</div>`,
    `</div>`,
    `<div class="torn-page-fpw-rec" data-part="recovery" aria-live="polite">${recovery(state)}</div>`,
    `<figcaption>A simulation on a simplified PostgreSQL heap page in PostgreSQL's own layout and checksum. A transfer of 10 between accounts 5 and 12 pruned the page and updated two rows after the checkpoint; under PostgreSQL the crash came while the committed page was being written back, and under SQLite's rollback journal while the uncommitted page was being written. Press a sector to choose whether its new contents reached disk (numbers are the accounts whose tuples the committed page keeps there). Free space is ignored in the comparison.</figcaption>`,
    `</figure>`,
  ].join("");
}
