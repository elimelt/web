// Markup of the board: the checks, four frames and what has been done. No DOM, so the build draws it too.

import { ATTACKS, CHECKS, THEIRS, VALUES, attack, mapped, way, won } from "./game.ts";
import type { Check, Game, Move, Step, Word } from "./game.ts";

export const RULES: Record<Check, string> = {
  owner: "An entry may only point at a frame that the guest owns.",
  writable: "A page table may not be mapped writable.",
  table: "A frame still mapped writable may not become a page table.",
  scan: "Before a frame becomes a page table, every word in it is checked.",
};
const NUMBER = (c: Check): number => CHECKS.indexOf(c) + 1;

const label = (e: Word): string => (e ? `frame ${e.frame}, ${e.write ? "write" : "read"}` : "empty");
const valueOf = (e: Word): number => VALUES.findIndex((v) => v?.frame === e?.frame && v?.write === e?.write);

const say = (m: Move): string =>
  m.do === "write" ? `frame ${m.frame}, word ${m.word} = ${label(m.entry)}` : m.do === "register" ? `making frame ${m.frame} a page table` : `unregistering frame ${m.frame}`;

/** A word that the scan of a new page table turned down. */
const scanned = (g: Game): boolean => g.refused?.move.do === "register" && g.refused.check !== "table";

export function rulesHtml(g: Game): string {
  const row = (c: Check | null, words: string) =>
    `<label class="fu-rule${c && c === g.off ? " fu-off" : ""}${c && (c === g.refused?.check || (c === "scan" && scanned(g))) ? " fu-no" : ""}"><input type="radio" name="fu-off" value="${c ?? "none"}"${c === g.off ? " checked" : ""} disabled><span>${words}</span></label>`;
  return CHECKS.map((c) => row(c, `<b>${NUMBER(c)}</b> <span class="fu-words">${RULES[c]}</span>`)).join("") + row(null, "None: all four are on");
}

function frameHtml(g: Game, n: number): string {
  const f = g.all[n];
  const over = won(g.all);
  if (n === THEIRS) {
    return `<section class="fu-frame fu-theirs${over ? " fu-open" : ""}" aria-label="Frame 3">
<h4>Frame 3</h4><p class="fu-uses">another guest’s</p>
<p class="fu-secret">${over ? "data<br>exposed" : "·····<br>·····"}</p>
<p class="fu-how">${over ? "An entry of this guest points here." : "Not mapped by this guest."}</p></section>`;
  }
  const writable = mapped(g.all, n, true);
  const how = way(g.all, n);
  const words = f.words
    .map((e, i) => {
      const at = valueOf(e);
      const options = VALUES.map((v, k) => `<option value="${k}"${k === at ? " selected" : ""}>${label(v)}</option>`).join("");
      return `<select data-key="w${n}${i}" aria-label="Frame ${n}, word ${i}"${how && !over ? "" : " data-shut"} disabled>${options}</select>`;
    })
    .join("");
  const can = how === "store" ? "The guest stores here without asking Xen." : how === "ask" ? "Xen checks each change." : "Not mapped writable, so the guest can't change it.";
  const button =
    n === 0
      ? `<span class="fu-inuse">in use by the processor</span>`
      : `<button type="button" data-key="r${n}" data-frame="${n}" value="${f.table ? "unregister" : "register"}"${over ? " data-shut" : ""} disabled>${f.table ? "Unregister" : "Make it a page table"}</button>`;
  return `<section class="fu-frame${f.table ? " fu-table" : ""}${writable ? " fu-writable" : ""}" aria-label="Frame ${n}">
<h4>Frame ${n}</h4><p class="fu-uses">${[f.table ? `<span class="fu-t">page table</span>` : "", writable ? `<span class="fu-w">writable</span>` : "", f.table || writable ? "" : "not in use"].join(" ")}</p>
${words}<p class="fu-how">${can}</p>${button}</section>`;
}

const stepHtml = (s: Step): string => `<li><span class="fu-who">${s.how === "ask" ? "Xen allowed" : "Stored directly:"}</span> ${say(s.move)}</li>`;

export function noteHtml(g: Game): string {
  if (won(g.all)) {
    const n = g.steps.length;
    const best = g.off ? ATTACKS[g.off].length : 0;
    const steps = (k: number) => `${k} step${k === 1 ? "" : "s"}`;
    return `<b class="fu-in">Frame 3 is mapped after ${steps(n)}.</b> ${n > best ? `The shortest attack takes ${steps(best)}.` : "No shorter attack exists."}`;
  }
  if (g.refused && scanned(g)) return `<b class="fu-in">Refused by check 4:</b> frame ${g.refused.move.frame} holds a word that breaks check ${NUMBER(g.refused.check)}.`;
  if (g.refused) return `<b class="fu-in">Refused by check ${NUMBER(g.refused.check)}:</b> ${say(g.refused.move)}.`;
  if (g.steps.length) return "No page table points at frame 3.";
  return g.off ? `Check ${NUMBER(g.off)} is off. Menus change an entry, and buttons change what a frame is used for.` : "All four checks are on. No sequence of steps maps frame 3.";
}

export const framesHtml = (g: Game): string => g.all.map((_, n) => frameHtml(g, n)).join("");
export const stepsHtml = (g: Game): string => g.steps.slice(-6).map(stepHtml).join("");

export function render(g: Game = attack("writable")): string {
  return `<fieldset class="fu-rules"><legend>Xen’s four checks. Choose one to switch off and see the shortest attack without it:</legend><div data-part="rules">${rulesHtml(g)}</div></fieldset>
<div class="fu-frames" data-part="frames">${framesHtml(g)}</div>
<div class="fu-foot"><p class="fu-note" data-part="note" role="status">${noteHtml(g)}</p><button type="button" data-part="again" disabled>Undo all steps</button></div>
<ol class="fu-steps" data-part="steps">${stepsHtml(g)}</ol>
<p class="fu-cap">A model with one level of tables. A frame holds two words; in a page table, a word is an entry that gives the guest read or write access to one frame. Undoing the steps makes the menus and buttons available for other moves.</p>`;
}
