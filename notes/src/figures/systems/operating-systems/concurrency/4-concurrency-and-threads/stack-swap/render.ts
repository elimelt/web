// Markup for one recorded call of swap(), from thread a to thread b: the
// fifteen instructions, both stacks and the registers, before instruction k.
// recorded.json was stepped through in gdb by record_switch.py.

import { esc } from "#lib/format.ts";
import { REGS, SWAP, type Reg } from "../swap.ts";
import recorded from "./recorded.json" with { type: "json" };

/** Just before %rsp changes. */
export const OPENING = 7;
export const LAST = SWAP.length;
/** Shown first: %rsp has just changed. */
export const SHOWN = OPENING + 1;

const STRINGS: Record<string, string> = recorded.strings;
const SYMBOLS: Record<string, string> = recorded.symbols;
type Who = "a" | "b";

const value = (reg: Reg, word: number): string => {
  if (reg === "rbx") return `i = ${word}`;
  const text = STRINGS[word];
  return text === undefined ? String(word) : `${reg === "rbp" ? "name = " : ""}“${esc(text)}”`;
};
const regHtml = (reg: Reg, word: number): string => `<code>${reg}</code> <span>${value(reg, word)}</span>`;
const back = (word: number): string => `back into ${SYMBOLS[word].split(" ")[0]}()`;

export function stackHtml(who: Who, k: number): string {
  const s = recorded.states[k];
  const at = recorded.rows[who];
  const live = (k > OPENING ? "b" : "a") === who;
  return s[who]
    .map((word, i) => {
      const written = who === "b" || i < 3 || k >= i - 2;
      const text = i === 1 ? "<span>padding</span>" : i < 3 ? `<span>${back(word)}</span>` : written ? regHtml(REGS[i - 3], word) : "";
      const gone = who === "b" && live && at[i] < s.rsp;
      const here = live && at[i] === s.rsp;
      const saved = i === 8 && (who === "a" ? k >= OPENING : k <= OPENING);
      const mark = here ? "<b>rsp ▸</b>" : saved ? "sp ▸" : "";
      return `<li class="${!text ? "ss-empty" : gone ? "ss-gone" : `ss-${who}`}"><i>${mark}</i><span class="ss-word">${text}</span></li>`;
    })
    .join("");
}

export function cpuHtml(k: number): string {
  const s = recorded.states[k];
  // The pops run from r15 up to rbp.
  const owner = (i: number): Who => (k - (OPENING + 1) >= REGS.length - i ? "b" : "a");
  const regs = REGS.map((r, i) => `<li class="ss-${owner(i)}"><span class="ss-word">${regHtml(r, s.regs[r])}</span></li>`).join("");
  return `${regs}<li class="ss-${k > OPENING ? "b" : "a"}"><span class="ss-word"><code>rsp</code> <span>…${s.rsp.toString(16).slice(-5)}</span></span></li>`;
}

export function codeHtml(k: number): string {
  return SWAP.map((op, i) => `<li${i === k ? ' class="ss-next" aria-current="step"' : i < k ? ' class="ss-done"' : ""} data-k="${i}"><code>${esc(op)}</code></li>`).join("");
}

export function sayHtml(k: number): string {
  if (k < 6) return k ? "a’s registers go onto a’s stack, one at a time." : "a has printed <code>a2</code> and called <code>yield()</code>, which has just called <code>swap()</code>.";
  if (k === 6) return "All six of a’s registers are on its stack. The next instruction stores a’s stack pointer.";
  if (k === 7) return "a’s stack pointer is stored in a’s <code>thread</code>. The next instruction loads b’s.";
  if (k === 8) return "<code>rsp</code> now points into b’s stack. Every other register still holds what a had in it.";
  if (k < 14) return "The pops read b’s stack, and b’s registers come back in the order opposite to the pushes.";
  if (k === 14) return "All six registers are b’s. <code>ret</code> takes the word that <code>rsp</code> points at, an address in b’s call of <code>yield()</code>.";
  return "Now in b’s <code>yield()</code>, which returns into b’s <code>count()</code>, where <code>i</code> becomes 2. The next thing printed is <code>b2</code>.";
}

export function render(k = SHOWN): string {
  return `<div class="ss-grid">
<div class="ss-code"><p>swap</p><ol data-part="code">${codeHtml(k)}</ol></div>
<div class="ss-col ss-left"><p>a’s stack</p><ol data-part="a">${stackHtml("a", k)}</ol></div>
<div class="ss-cpu"><p>the CPU</p><ol data-part="cpu">${cpuHtml(k)}</ol></div>
<div class="ss-col ss-right"><p>b’s stack</p><ol data-part="b">${stackHtml("b", k)}</ol></div>
</div>
<div class="ss-foot"><span class="ss-buttons"><button type="button" name="back" disabled>Back</button><button type="button" name="step" disabled>Step</button></span><p data-part="say" aria-live="polite">${sayHtml(k)}</p></div>`;
}
