// Markup for the ARIES stepper. The build renders the figure at its preset
// crash point with recovery not yet started; client.ts redraws the same parts
// from these functions after every step.

import { esc } from "../../shared/format";
import {
  LAYOUT,
  committedContents,
  contents,
  crashAt,
  signed,
  startRecovery,
  timeline,
  type CrashImage,
  type PageId,
  type Rcv,
  type Rec,
  type Timeline,
} from "./model";

export interface Props {
  crash?: unknown;
  write?: unknown;
}

export const DEFAULT_CRASH = 14;
export const DEFAULT_WRITE: PageId[] = ["P2"];
const PAGES = Object.keys(LAYOUT.pages);

export function parseProps(props: Props, max: number): { crash: number; write: PageId[] } {
  const c = Number(props.crash);
  const crash = Number.isInteger(c) && c >= 0 && c <= max ? c : DEFAULT_CRASH;
  const write = typeof props.write === "string" ? props.write.split(/[\s,]+/).filter((p) => PAGES.includes(p)) : DEFAULT_WRITE;
  return { crash, write };
}

function short(r: Rec): string {
  switch (r.kind) {
    case "update":
      return `${r.page}: ${r.slot} ${signed(r.delta)}`;
    case "clr":
      return `CLR ${r.page}: ${r.slot} ${signed(r.delta)}, undoNext ${r.undoNext || "–"}`;
    case "begin_ckpt":
      return "begin_checkpoint";
    case "end_ckpt":
      return "end_checkpoint";
    default:
      return r.kind;
  }
}

const recTx = (r: Rec): string => ("tx" in r ? r.tx : "");

/**
 * The log: records up to the crash (with the background page writes between
 * them), a line for each crash, and the records recovery appended. `crashes`
 * lists the durable log length at each crash, first to last.
 */
export function logList(s: Rcv, tl: Timeline, crashes: number[], written: PageId[]): string {
  const rows: string[] = [];
  const wrote = new Set(s.mark.wrote ?? []);
  const first = crashes[0];
  const row = (r: Rec) => {
    const cls = [`ar-rec`, `k-${r.kind}`];
    if (r.lsn > first) cls.push("rcv");
    if (s.mark.lsn === r.lsn) cls.push("cur");
    if (wrote.has(r.lsn)) cls.push("fresh");
    rows.push(`<li class="${cls.join(" ")}"><span class="ar-lsn">${r.lsn}</span><span class="ar-tx">${esc(recTx(r))}</span><span class="ar-desc">${esc(short(r))}</span></li>`);
  };
  const note = (text: string) => rows.push(`<li class="ar-flush"><span class="ar-lsn"></span><span class="ar-desc">${esc(text)}</span></li>`);
  const crashLine = (i: number) => rows.push(`<li class="ar-crash"><span>${i === 0 ? "crash" : "crash during recovery"}</span></li>`);
  const before = (k: number) => {
    if (k <= first) for (const p of tl.flushesAfter[k] ?? []) note(`${p} written to disk (not logged)`);
    if (k === first) {
      if (written.length) note(`${written.join(", ")} written to disk at the crash`);
      crashLine(0);
    }
    crashes.forEach((c, i) => {
      if (i > 0 && c === k) crashLine(i);
    });
  };
  before(0);
  for (const r of s.log) {
    row(r);
    before(r.lsn);
  }
  return `<ol class="ar-loglist">${rows.join("")}</ol>`;
}

const STATUS: Record<string, string> = { running: "active", aborting: "aborting", committed: "committed" };

export function tables(s: Rcv): string {
  const tt = Object.values(s.tt).sort((a, b) => a.tx.localeCompare(b.tx));
  const ttRows = tt.length
    ? tt.map((t) => `<tr><td>${esc(t.tx)}</td><td>${STATUS[t.status]}</td><td>${t.lastLSN}</td><td>${t.status === "committed" ? "–" : t.undoNext || "–"}</td></tr>`).join("")
    : `<tr><td colspan="4" class="ar-empty">empty</td></tr>`;
  const dpt = Object.entries(s.dpt).sort((a, b) => a[0].localeCompare(b[0]));
  const dptRows = dpt.length ? dpt.map(([p, l]) => `<tr><td>${p}</td><td>${l}</td></tr>`).join("") : `<tr><td colspan="2" class="ar-empty">empty</td></tr>`;
  const extra: string[] = [];
  if (s.redoLSN) extra.push(`RedoLSN ${s.redoLSN}`);
  if (s.phase === "undo" && s.toUndo.length) extra.push(`to undo: ${[...s.toUndo].sort((a, b) => b - a).join(", ")}`);
  return (
    `<div class="ar-tt"><table class="ar-table"><caption>Transaction table</caption><thead><tr><th>Tx</th><th>Status</th><th>lastLSN</th><th>undoNext</th></tr></thead><tbody>${ttRows}</tbody></table></div>` +
    `<div class="ar-dpt"><table class="ar-table"><caption>Dirty page table</caption><thead><tr><th>Page</th><th>recLSN</th></tr></thead><tbody>${dptRows}</tbody></table>` +
    `<p class="ar-ptrs">${extra.length ? esc(extra.join(" · ")) : "&nbsp;"}</p></div>`
  );
}

function pageRow(label: string, img: { lsn: number; slots: Record<string, number> } | undefined, hot: string | null): string {
  if (!img) return `<div class="ar-prow"><span class="ar-where">${label}</span><span class="ar-none">not in buffer</span></div>`;
  const slots = Object.entries(img.slots)
    .map(([k, v]) => `<span class="ar-slot${hot === k ? " hot" : ""}">${k}&nbsp;<b>${v}</b></span>`)
    .join("");
  return `<div class="ar-prow"><span class="ar-where">${label}</span>${slots}<span class="ar-plsn">pageLSN&nbsp;${img.lsn}</span></div>`;
}

export function pages(s: Rcv): string {
  return PAGES.map((p) => {
    const hot = s.mark.page === p ? s.mark.slot ?? null : null;
    return `<div class="ar-page${s.mark.page === p ? " cur" : ""}"><div class="ar-pname">${p}</div>${pageRow("disk", s.disk[p], null)}${pageRow("buffer", s.buf[p], hot)}</div>`;
  }).join("");
}

export function phases(s: Rcv): string {
  const order = ["analysis", "redo", "undo", "done"];
  const at = order.indexOf(s.phase);
  return order
    .map((p, i) => `<span class="ar-phase${i === at ? " now" : i < at ? " past" : ""}">${p === "done" ? "Done" : p[0].toUpperCase() + p.slice(1)}</span>`)
    .join("");
}

const fmt = (db: Record<string, number>): string =>
  Object.entries(db)
    .map(([k, v]) => `${k} ${v}`)
    .join(" · ");

export function verdict(s: Rcv, img: CrashImage, round: number): string {
  if (s.phase !== "done") {
    const committed = [...new Set(img.log.filter((r) => r.kind === "commit").map(recTx))];
    return `Committed before the crash: ${committed.length ? committed.join(", ") : "none"}. Expected after recovery: ${fmt(committedContents(img))}.${round > 1 ? ` (Recovery run ${round}, after a crash during recovery.)` : ""}`;
  }
  const got = contents(s);
  const want = committedContents(img);
  const ok = Object.keys(want).every((k) => got[k] === want[k]);
  return ok
    ? `Recovered: ${fmt(got)}. This equals the initial values plus the updates of the committed transactions only.`
    : `Recovered: ${fmt(got)}, which differs from the committed state ${fmt(want)}.`;
}

export function writeBoxes(dirty: PageId[], write: PageId[]): string {
  return PAGES.map((p) => {
    const isDirty = dirty.includes(p);
    return `<label class="ar-check${isDirty ? "" : " clean"}"><input type="checkbox" name="write" value="${p}"${isDirty && write.includes(p) ? " checked" : ""} data-dirty="${isDirty ? 1 : 0}" disabled> ${p}${isDirty ? "" : " (clean)"}</label>`;
  }).join("");
}

export function render(props: Props): string {
  const tl = timeline();
  const max = tl.full.length;
  const { crash, write } = parseProps(props, max);
  const { img, dirty } = crashAt(crash, write);
  const s = startRecovery(img);
  return [
    `<figure class="ar" data-crash="${crash}" data-write="${esc(write.join(","))}">`,
    `<form class="ar-controls">`,
    `<label class="ar-slider"><span>Crash after LSN <output name="crash">${crash}</output></span><input type="range" name="crash" min="0" max="${max}" step="1" value="${crash}" disabled></label>`,
    `<fieldset class="ar-writes"><legend>Dirty pages written to disk at the crash (steal)</legend><div data-part="writes">${writeBoxes(dirty, write)}</div></fieldset>`,
    `</form>`,
    `<div class="ar-bar"><button type="button" name="next" class="ar-primary" disabled>Next step</button><button type="button" name="phase" disabled>Finish phase</button><button type="button" name="back" disabled>Back</button><button type="button" name="reset" disabled>Restart</button><button type="button" name="recrash" disabled>Crash now</button></div>`,
    `<div class="ar-phases" data-part="phases">${phases(s)}</div>`,
    `<p class="ar-note" data-part="note" aria-live="polite">${esc(s.note)}</p>`,
    `<div class="ar-grid">`,
    `<div class="ar-log"><div class="ar-head">Log (durable part)</div><div data-part="log">${logList(s, tl, [crash], write.filter((p) => dirty.includes(p)))}</div></div>`,
    `<div class="ar-state"><div class="ar-tables" data-part="tables">${tables(s)}</div><div class="ar-pages" data-part="pages">${pages(s)}</div></div>`,
    `</div>`,
    `<p class="ar-verdict" data-part="verdict">${esc(verdict(s, img, 1))}</p>`,
    `<figcaption>Simulation of ARIES restart recovery, computed in the browser by the model in the figure's source; the site's tests check it on thousands of random logs, crash points and page-write sets against a replay of committed transactions only, including crashes during recovery. An update record logs an operation on one record of one page (physiological logging), so reapplying it twice would double it; the pageLSN test prevents that. Records after the crash point were never written. Crash now crashes during recovery, keeping the log written so far and writing no pages, and starts recovery again.</figcaption>`,
    `</figure>`,
  ].join("");
}
