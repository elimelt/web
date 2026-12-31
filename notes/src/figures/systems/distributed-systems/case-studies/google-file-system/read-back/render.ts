// Markup for the file, the program and what the program returns.

import { esc } from "#lib/format.ts";
import { appendAll, CHUNK, COPIES, HALF, parse, read, RECORDS, verdict, type Entry, type Line, type Run, type State } from "./model.ts";

/** read() as printed in read_back.py; the test compares the two. Lines with a name can be switched off. */
export const PROGRAM: [Line | "", string][] = [
  ["", "def read(data):"],
  ["", "    found = {}"],
  ["", "    i = 0"],
  ["", "    while i < len(data):"],
  ["", '        n = data[i] - ord("0")'],
  ["", "        if not 1 <= n <= 9:"],
  ["", "            i += 1"],
  ["", "            continue"],
  ["", "        crc = data[i + 1 : i + 5]"],
  ["", "        body = data[i + 5 : i + 5 + n]"],
  ["", "        key = i"],
  ["check", "        if checksum(body) != crc:"],
  ["check", "            i += 1"],
  ["check", "            continue"],
  ["id", "        key = body[-2:]"],
  ["last", "        found.pop(key, None)"],
  ["", "        found[key] = body[:-2]"],
  ["", "        i += 5 + n"],
  ["", "    return list(found.values())"],
];
const WHAT: Record<Line, string> = {
  check: "Skip a record whose checksum is wrong",
  id: "Identify a record by its id",
  last: "Move a repeated record to its later place",
};

const entryAt = (log: Entry[], at: number): Entry | undefined => log.find((e) => e[2] <= at && at < e[3]);

export function cellName(run: Run, faults: State["faults"], r: number, at: number): string {
  const c = run.copies[r][at];
  const what = c === undefined ? "nothing" : c === "\0" ? "zero" : c;
  return `Copy ${COPIES[r]}, byte ${at}, ${what}${faults.some(([q, o]) => q === r && o === at) ? ", disk fails here" : ""}`;
}

// One half of a chunk is one SVG, so that a phone can put the halves one under the other.
const X = 15; // where the first cell begins
const W = 12;
const TOP = 16;
const ROW = 24; // tall enough for a finger

function halfSvg(run: Run, faults: State["faults"], from: number): string {
  const x = (at: number) => +(X + (at - from) * W).toFixed(1);
  const labels = run.log
    .map(([id, attempt, start, end, failed]) => {
      // A label stands where its try begins, or in the next half if fewer than four bytes are left in this one.
      const cut = Math.floor(start / HALF) * HALF + HALF;
      const [a, b] = end <= cut ? [start, end] : cut - start > 3 ? [start, cut] : [cut, end];
      if (a < from || a >= from + HALF) return "";
      const text = id === "pad" ? (b - a > 3 ? "padding" : "") : failed.length ? `failed on ${COPIES[failed[0]]}` : attempt > 1 ? "retry" : "";
      return text && `<text class="rb-label" x="${x(a) + 1}" y="11">${text}</text>`;
    })
    .join("");
  const rows = COPIES.map((name, r) => {
    const y = TOP + r * ROW;
    const kinds = Array.from({ length: HALF }, (_, i) => {
      const c = run.copies[r][from + i];
      return c === undefined ? "" : c === "\0" ? "rb-zero" : entryAt(run.log, from + i)![4].length ? "rb-try" : "rb-saved";
    });
    // One rectangle behind each stretch of cells of a kind, so that no seams show.
    let fills = "";
    for (let i = 0, j = 0; i < HALF; i = j) {
      while (j < HALF && kinds[j] === kinds[i]) j++;
      if (kinds[i]) fills += `<rect class="${kinds[i]}" x="${x(from + i)}" y="${y}" width="${((j - i) * W).toFixed(1)}" height="${ROW - 2}"/>`;
    }
    const cells = Array.from({ length: HALF }, (_, i) => {
      const at = from + i;
      const c = run.copies[r][at];
      const e = entryAt(run.log, at);
      const text = c === undefined ? "" : `<text class="${c === "\0" || at - e![2] < 5 || at >= e![3] - 2 ? "rb-dim" : ""}" x="${(x(at) + W / 2).toFixed(1)}" y="${y + 15.5}">${c === "\0" ? "·" : esc(c)}</text>`;
      const first = e && e[0] !== "pad" && at === e[2] && c !== undefined ? `<path class="rb-first" d="M${x(at)} ${y}v${ROW - 2}"/>` : "";
      const fault = faults.some(([q, o]) => q === r && o === at) ? `<path class="rb-fault" d="M${x(at) + 1} ${y - 1}v${ROW}"/>` : "";
      return `<g class="rb-cell" role="gridcell" data-r="${r}" data-at="${at}" tabindex="-1"><rect class="rb-hit" x="${x(at)}" y="${y}" width="${W}" height="${ROW - 2}"/>${text}${first}${fault}</g>`;
    }).join("");
    return `<g role="row"><text class="rb-copy" role="rowheader" x="0" y="${y + 15.5}">${name}</text>${fills}${cells}</g>`;
  }).join("");
  return `<svg viewBox="0 0 352 ${TOP + 3 * ROW}" role="presentation">${labels}${rows}</svg>`;
}

export function fileHtml(run: Run, faults: State["faults"]): string {
  const size = Math.max(...run.log.map((e) => e[3]));
  const chunks = Math.ceil(size / CHUNK);
  return Array.from({ length: chunks }, (_, k) => {
    const at = k * CHUNK;
    const second = size > at + HALF ? halfSvg(run, faults, at + HALF) : "";
    return `<div class="rb-chunk"><div class="rb-name">Chunk ${k + 1}</div>${halfSvg(run, faults, at)}${second}</div>`;
  }).join("");
}

export function outputHtml(run: Run, on: State["on"]): string {
  const words = new Set(RECORDS.map(([, w]) => w));
  const reads = run.copies.map((c) => read(c, on));
  const rows = reads
    .map((found, r) => {
      const items = found
        .map(({ word, at }) => {
          const failed = entryAt(run.log, at)![4].length > 0;
          const torn = !words.has(word);
          return `<li class="${failed ? "rb-try" : "rb-saved"}${torn ? " rb-torn" : ""}">${esc(word.replaceAll("\0", "·"))}</li>`;
        })
        .join(" ");
      return `<div class="rb-out"><b>${COPIES[r]}</b><ol aria-label="Words read from copy ${COPIES[r]}">${items}</ol></div>`;
    })
    .join("");
  const { tone, text } = verdict(run, reads);
  return `${rows}<p class="rb-verdict rb-${tone}">${text}</p>`;
}

function programHtml(on: State["on"]): string {
  const out: string[] = [];
  for (let i = 0; i < PROGRAM.length; ) {
    const [line] = PROGRAM[i];
    const block: string[] = [];
    while (i < PROGRAM.length && PROGRAM[i][0] === line) block.push(PROGRAM[i++][1]);
    const code = block.map((l) => `<code>${l.match(/^ */)![0]}<span>${esc(l.trimStart())}</span></code>`).join("");
    out.push(line ? `<label class="rb-switch"><input type="checkbox" name="${line}" aria-label="${WHAT[line]}"${on.has(line) ? " checked" : ""} disabled><span>${code}</span></label>` : `<div class="rb-fixed">${code}</div>`);
  }
  return out.join("");
}

export function render(state = "check+id+last"): string {
  const { faults, retry, on } = parse(state);
  const run = appendAll(faults, retry);
  return `<div class="rb-file" data-part="file" role="grid" aria-label="The bytes of three copies of one file. Press a byte to make that disk fail while it writes it.">${fileHtml(run, faults)}</div>
<p class="rb-key"><span><i class="rb-saved"></i>reported saved</span> <span><i class="rb-try"></i>left by a failed attempt</span> <span><i class="rb-dot">·</i>zero byte</span> <span><i class="rb-mark"></i>a disk fails here:</span> press anywhere in a copy to add one, or on the mark to remove it</p>
<label class="rb-retry"><input type="checkbox" name="retry"${retry ? " checked" : ""} disabled><span>A writer whose append failed retries</span></label>
<div class="rb-two"><div class="rb-program">${programHtml(on)}</div>
<div class="rb-result"><p class="rb-title">read() returns, from each copy</p><div data-part="output" aria-live="polite">${outputHtml(run, on)}</div></div></div>`;
}
