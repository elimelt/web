// Markup for the header figure. The build draws a finished state with it, and
// the browser reuses the pieces that change.

import { BITS, CHECK_WORD, ROWS, firstByte, hex, judge, misread, sent, state, type Judged, type Rule } from "./model.ts";

const n = (v: number): string => v.toLocaleString("en-US");

export interface Cell { bit: string; flipped: boolean; start: boolean }

export function cells(j: Judged, flips: Set<number>): Cell[] {
  const starts = new Set(j.starts);
  return Array.from({ length: BITS }, (_, i) => ({
    bit: String((j.words[i >> 4] >> (15 - (i & 15))) & 1),
    flipped: flips.has(i),
    start: starts.has(i),
  }));
}

export const cellClass = (c: Cell): string => ["eh-bit", c.flipped && "eh-flipped", c.start && "eh-start"].filter(Boolean).join(" ");
export const cellLabel = (i: number, c: Cell): string => `${ROWS[i >> 4]}, bit ${(i & 15) + 1} of 16: ${c.bit}${c.flipped ? ", flipped" : ""}`;

/** The row under the header, one entry per column. A sum that nothing changes shows a 0 at its end. */
export function result(rule: Rule, j: Judged): string[] {
  if (rule === "sum") {
    const still = j.columns.every((c) => c === 0);
    return j.columns.map((c, i) => (c ? (c > 0 ? `+${c}` : `−${-c}`) : still && i === 15 ? "0" : ""));
  }
  return Array.from({ length: 16 }, (_, c) => String((j.value >> (15 - c)) & 1));
}

/** `shape`: a tap lays down copies of G's shape. */
export function verdict(rule: Rule, flips: Set<number>, j: Judged, shape = false): string {
  const k = flips.size;
  if (!k) return `<b>Accepted.</b> This is the header as it was sent.`;
  const first = firstByte(j.words);
  const but = first && ` ${first}`;
  const bits = k === 1 ? "one flipped bit" : `${k} flipped bits`;
  if (rule === "sum") {
    if (!j.accepted) return `<b>Rejected.</b> The damage ${j.change > 0 ? "adds" : "subtracts"} ${n(Math.abs(j.change))} ${j.change > 0 ? "to" : "from"} the total, which is ${hex(j.value)} instead of 0xffff.`;
    const why = j.change ? `The changes add up to ${n(j.change)}, which counts as zero in ones’ complement addition.` : "The changes add up to zero.";
    return `<b class="eh-in">Accepted, with ${bits}.</b> ${why}${but}`;
  }
  if (!j.accepted && shape) return `<b>Rejected.</b> The remainder is ${hex(j.value)}, and copies of G can’t change it. Restore all bits first.`;
  const old = judge("sum", flips).accepted ? "accept" : "reject";
  const other = ` <span class="eh-other">The Internet checksum would ${old} this damage.</span>`;
  if (!j.accepted) return `<b>Rejected.</b> The remainder is ${hex(j.value)}, not zero.${other}`;
  return `<b class="eh-in">Accepted, with ${bits}.</b> They are ${j.starts.length === 1 ? "one copy of G. The dot marks where it starts." : `the sum of ${j.starts.length} shifted copies of G. A dot marks where each one starts.`}${other}${but}`;
}

export function reading(rule: Rule, j: Judged): string {
  const changed = misread(sent(rule), j.words);
  if (!changed.length) return "Every field reads as it was sent.";
  const spell = (v: string) => v.replace("DF", "don’t fragment").replace("MF", "more fragments");
  return changed.map((f) => `<span class="eh-field">${f.name} <s>${spell(f.was)}</s> <b>${spell(f.now)}</b></span>`).join(" ");
}

export function render(rule: Rule, start: string): string {
  const flips = state(rule, start);
  const j = judge(rule, flips);
  const cs = cells(j, flips);
  const rows = ROWS.map((name, w) => {
    const label = w > 0 && ROWS[w - 1] === name ? "" : name;
    const bits = cs.slice(w * 16, w * 16 + 16).map((c, k) => {
      const i = w * 16 + k;
      return `<button type="button" class="${cellClass(c)}" data-i="${i}" tabindex="${i ? -1 : 0}" aria-pressed="${c.flipped}" aria-label="${cellLabel(i, c)}" disabled>${c.bit}</button>`;
    });
    return `<div class="eh-row${w === CHECK_WORD ? " eh-check" : ""}${label ? "" : " eh-more"}"><span class="eh-name">${label}</span><span class="eh-bits">${bits.join("")}</span></div>`;
  }).join("");
  const under = result(rule, j).map((v) => `<i>${v}</i>`).join("");
  const brush = rule === "sum" ? "" : `<fieldset class="eh-brush"><legend>A tap flips</legend><label><input type="radio" name="brush-crc" value="bit" checked disabled> one bit</label><label><input type="radio" name="brush-crc" value="shape" disabled> the shape of G, from that bit on</label></fieldset>`;
  return `<div class="eh-tools">${brush}<button type="button" class="eh-reset" data-part="reset" disabled>Restore all bits</button></div>
<div class="eh-grid" data-part="grid" role="group" aria-label="The header, 160 bits. Arrow keys move, Enter flips.">${rows}</div>
<div class="eh-row eh-result"><span class="eh-name">${rule === "sum" ? "effect on the total" : "remainder"}</span><span class="eh-bits" data-part="result" aria-hidden="true">${under}</span></div>
<p class="eh-verdict" data-part="verdict" aria-live="polite">${verdict(rule, flips, j)}</p>
<p class="eh-reading" data-part="reading">${reading(rule, j)}</p>`;
}
