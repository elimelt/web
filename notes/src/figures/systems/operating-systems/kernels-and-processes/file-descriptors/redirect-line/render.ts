// Markup for the redirection line: the typed line, then slots on the left,
// each file as a strip of bytes, and its descriptions above and below it with
// an arrow to the byte where the next write would land.

import { esc } from "#lib/format.ts";
import { answer, LINE, NULL, refused, run, SLOTS, TERMINAL, text, WRITES, type Byte, type Description, type State } from "./model.ts";

export const START = ">log 2>log";
export const PIECES = [">log", ">>log", "2>log", "2>>log", "2>&1"];
const STEPS = ["the shell", "one", "ERROR", "two"];

const SLOT = 30;
const BOX = 26;
const CELL_H = 24;
const LOST = 14;

const glyph = (c: string) => (c === "\n" ? "↵" : esc(c));

/** The box's words: how it was opened, and its position. */
function words(d: Description): string {
  if (d.file === TERMINAL) return "read, write";
  if (d.append) return "append, at the end";
  const mode = d.read && d.write ? "read, write" : d.read ? "read" : "write";
  return `${mode}, at byte ${d.at}`;
}

function draw(s: State, width: number): string {
  const wide = width > 400;
  const cell = wide ? 23 : 14.6;
  const left = wide ? 190 : 74;
  const box = wide ? 150 : 124;
  const slotW = wide ? 80 : 34;
  const ds = [...new Set(s.slots.filter((d) => d !== null))];
  const files = [...s.files.keys()].sort((a, b) => Number(b === TERMINAL) - Number(a === TERMINAL));
  const at = new Map<Description, number>();
  const back: string[] = [];
  const front: string[] = [];
  let y = 0;
  for (const file of files) {
    const bytes = s.files.get(file)!;
    const mine = ds.filter((d) => d.file === file);
    const note = file === NULL ? "keeps nothing" : s.emptied.includes(file) ? "emptied by >" : "";
    front.push(`<text class="rl-file" x="${left}" y="${y + 13}">${esc(file)}${note ? `<tspan class="rl-soft" dx="8">${note}</tspan>` : ""}</text>`);
    y += 21;
    const above = mine.filter((_, i) => i !== 1);
    const below = mine.filter((_, i) => i === 1);
    const strip = y + above.length * (BOX + 6) + (above.length ? 8 : 0);
    const deep = Math.max(0, ...bytes.map((b) => b.lost.length));
    const end = strip + CELL_H + deep * LOST;
    const place = (d: Description, top: number, tip: number) => {
      at.set(d, top + BOX / 2);
      const x = left + (d.append ? bytes.length : d.at) * cell + 1;
      const down = tip > top;
      // From behind the box when the byte is above or below it, else round a corner.
      const mid = top + BOX / 2;
      const turn = Math.max(0, Math.min(6, x - left - box));
      const from = turn ? `M${left + box - 1} ${mid}H${x - turn}Q${x} ${mid} ${x} ${mid + (down ? turn : -turn)}` : `M${Math.min(x, left + box - 1)} ${mid}`;
      back.push(`<path class="rl-wire" d="${from}V${tip + (down ? -5 : 5)}"/><path class="rl-tip" d="M${x - 4.5} ${tip + (down ? -7 : 7)}h9L${x} ${tip}z"/>`);
      front.push(`<rect class="rl-box" x="${left}" y="${top}" width="${box}" height="${BOX}" rx="13"/><text class="rl-words" x="${left + box / 2}" y="${top + 17.5}">${words(d)}</text>`);
    };
    above.forEach((d, i) => place(d, y + i * (BOX + 6), strip - 1));
    const cells = bytes.map((b: Byte, i) => {
      const x = left + i * cell;
      const lost = b.lost.map((l, k) => `<text class="rl-lost" x="${x + cell / 2}" y="${strip + CELL_H + 11 + k * LOST}">${glyph(l.char)}</text>`).join("");
      return `<rect class="rl-by${b.by}" x="${x}" y="${strip}" width="${cell}" height="${CELL_H}"/><text class="rl-byte${b.char === "\n" ? " rl-soft" : ""}" x="${x + cell / 2}" y="${strip + 17}">${glyph(b.char)}</text>${lost}`;
    });
    if (!bytes.length) cells.push(`<rect class="rl-none" x="${left + 0.5}" y="${strip + 0.5}" width="${cell - 1}" height="${CELL_H - 1}"/>`);
    front.push(...cells);
    y = end;
    for (const d of below) {
      const x = d.append ? bytes.length : d.at;
      const crossed = Math.max(bytes[x]?.lost.length ?? 0, bytes[x - 1]?.lost.length ?? 0);
      place(d, end + 14, strip + CELL_H + crossed * LOST + 1);
      y = end + 14 + BOX;
    }
    y += 20;
  }
  const shown = Math.max(4, s.slots.findLastIndex((d) => d !== null) + 1);
  const height = Math.max(y - 18, 21 + shown * SLOT + 1);
  front.push(`<text class="rl-soft" x="0" y="13">slots</text>`);
  for (let i = 0; i < shown; i++) {
    const top = 21 + i * SLOT;
    const d = s.slots[i];
    front.push(`<rect class="rl-slot rl-by${i}" x="0.5" y="${top + 0.5}" width="${slotW}" height="${SLOT}"/><text class="rl-num" x="${wide ? 14 : 8}" y="${top + 20}">${i}</text>`);
    if (!d) {
      if (wide) front.push(`<text class="rl-soft rl-empty" x="${slotW - 8}" y="${top + 19}">empty</text>`);
      continue;
    }
    const x = slotW - (wide ? 12 : 8);
    const to = at.get(d)!;
    const mid = top + SLOT / 2;
    const bend = (left - x) / 2;
    front.push(`<circle class="rl-dot" cx="${x}" cy="${mid}" r="3.5"/><path class="rl-wire" d="M${x} ${mid}C${x + bend} ${mid} ${left - bend} ${to} ${left - 6} ${to}"/><path class="rl-tip" d="M${left - 8} ${to - 4.5}v9L${left - 1} ${to}z"/>`);
  }
  return `<svg class="${wide ? "rl-wide" : "rl-narrow"}" viewBox="0 0 ${width} ${height}" aria-hidden="true">${back.join("")}${front.join("")}</svg>`;
}

export const drawing = (s: State): string => draw(s, 640) + draw(s, 342);

const quote = (bytes: Byte[]) => `“${esc(text(bytes).trimEnd().replaceAll("\n", "↵"))}”`;

/** What the files hold now, and why a write failed or was overwritten. */
export function verdict(s: State, steps: number): string {
  if (!steps) return "The shell has set up the slots. <code>both</code> has not written anything yet.";
  const how = steps === WRITES.length ? answer(s) : null;
  const lead = how === "shared" ? "<code>log</code> holds <b>all three words</b>, because both slots point to one description." : how === "append" ? "<code>log</code> holds <b>all three words</b>, because both descriptions append." : "";
  const failed = [1, 2].filter((fd) => WRITES.slice(0, steps).some((w) => w.fd === fd) && refused(s.slots[fd]));
  const why = failed.map((fd) => `Writes to ${fd} fail with <code>EBADF</code>, because ${s.slots[fd] ? "its description was opened for reading" : "its slot is empty"}.`);
  const holds = [...s.files].filter(([f, b]) => f !== NULL && (b.length || f === "log")).map(([f, b]) => (f === TERMINAL ? `The terminal shows ${quote(b)}.` : b.length ? `<code>${esc(f)}</code> holds ${quote(b)}.` : `<code>${esc(f)}</code> is empty.`));
  const gone = s.files.get("log")!.reduce((n, b) => n + b.lost.length, 0);
  const over = gone ? `${gone} bytes were overwritten.` : "";
  return [lead, ...(lead ? [] : holds), over, ...why].filter(Boolean).join(" ");
}

export function render(): string {
  const s = run(START);
  const pieces = PIECES.map((p) => `<button type="button" data-add="${esc(p)}" disabled>${esc(p)}</button>`).join("");
  const steps = STEPS.map((w, i) => `<button type="button" data-step="${i}" aria-pressed="${i === WRITES.length}" disabled>${w}</button>`).join("");
  return `<label class="rl-line"><span>$ ./both</span><input type="text" name="line" value="${esc(START)}" aria-label="Redirections for both" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" maxlength="${LINE}" disabled></label>
<div class="rl-pieces" role="group" aria-label="Add a redirection">${pieces}<button type="button" data-add="" aria-label="Remove the last redirection" disabled>⌫</button></div>
<div class="rl-draw" data-part="draw">${drawing(s)}</div>
<div class="rl-steps" role="group" aria-label="Show the state after">after ${steps}</div>
<p class="rl-verdict" data-part="verdict" aria-live="polite">${verdict(s, WRITES.length)}</p>`;
}
