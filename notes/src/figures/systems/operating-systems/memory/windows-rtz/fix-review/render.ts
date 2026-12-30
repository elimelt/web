// Markup for the review: the fixes, the loop whose lines are places for the
// interrupt, what xmm0 holds on the way, the page that results, and what the
// real program did with 30,000 interrupts.

import { count } from "#lib/format.ts";
import { FIXES, RECORDED, RUNS, ZERO, dirty, run, steps, type Fix, type Outcome, type Step } from "./model.ts";

export const NAMES: Record<Fix, string> = {
  none: "No fix",
  reload: "Load a new zero before every store",
  block: "Hold interrupts back during the zeroing",
  driver: "Save xmm0 in the driver, around its copy",
  entry: "Save xmm0 on every interrupt again",
};

const CODE: Record<Step, string> = {
  zero: "pxor xmm0, xmm0",
  store: "movdqu [rdi], xmm0",
  next: "add rdi, 16",
  loop: "sub rsi, 16; jnz loop",
};

export const FIRST: { fix: Fix; at: Step } = { fix: "none", at: "next" };

const value = (v: string) => (v === ZERO ? `<code class="fr-zero">zero</code>` : `<code class="fr-bad">${v}</code>`);

export function loopHtml(fix: Fix, at: Step, live: boolean): string {
  const n = RECORDED[fix].landed;
  const rows = steps(fix)
    .map(
      (s, i) =>
        `<label${s === at ? ' class="fr-at"' : ""}><input type="radio" name="at" value="${s}"${s === at ? " checked" : ""}${live ? "" : " disabled"}><code>${CODE[s]}</code><span>${count(n[i])}</span></label>`,
    )
    .join("");
  return `<legend>Interrupt before <span>recorded hits</span></legend>${rows}`;
}

export function traceHtml(fix: Fix, o: Outcome): string {
  const row = (what: string, v: string) => `<li><span>${what}</span>${value(v)}</li>`;
  if (fix === "block") return row("the loop runs to its end", ZERO) + row("then the driver copies", o.copied);
  const back = { none: "back in the loop", reload: "back in the loop", block: "", driver: "the driver puts it back", entry: "the return puts it back" }[fix];
  return row("before the interrupt", ZERO) + row("after the driver’s copy", o.copied) + row(back, o.back) + row("at the next store", o.stored);
}

export function pageHtml(o: Outcome): string {
  return o.page
    .map((b, i) => {
      const here = i === o.resumes ? ' class="fr-resumes"' : "";
      const text = b === ZERO ? `<code class="fr-zero">${"·".repeat(16)}</code>` : `<code class="fr-bad">${b}</code>`;
      return `<li${here}><span>${i * 16}</span>${text}</li>`;
    })
    .join("");
}

export function verdict(fix: Fix, o: Outcome): string {
  const bad = dirty(o);
  if (!bad.length) return fix === "block" ? "The page is clean. The interrupt came when the loop had finished." : "The page is clean.";
  if (bad.length === 1) return `Bytes ${bad[0] * 16} to ${bad[0] * 16 + 15} are wrong, and the next pass starts from a new zero.`;
  return `Every byte from ${bad[0] * 16} on is wrong.`;
}

export function recordHtml(fix: Fix): string {
  const r = RECORDED[fix];
  const bar = (label: string, n: number) => `<li><span>${label}</span><i><b style="width:${((100 * n) / RUNS).toFixed(2)}%"></b></i><strong>${count(n)}</strong></li>`;
  return bar("pages not zeroed", r.pages) + bar("wrong sums", r.sums);
}

export function render(): string {
  const { fix, at } = FIRST;
  const o = run(fix, at);
  const fixes = FIXES.map((f) => `<label><input type="radio" name="fix" value="${f}"${f === fix ? " checked" : ""} disabled><span>${NAMES[f]}</span></label>`).join("");
  return `<fieldset class="fr-fixes" data-part="fixes"><legend>The fix</legend>${fixes}</fieldset>
<div class="fr-cols">
<div><fieldset class="fr-loop" data-part="loop">${loopHtml(fix, at, false)}</fieldset>
<p class="fr-head">What xmm0 holds</p><ol class="fr-trace" data-part="trace">${traceHtml(fix, o)}</ol></div>
<div><p class="fr-head">The page afterwards</p><ol class="fr-page" data-part="page">${pageHtml(o)}</ol>
<p class="fr-verdict" data-part="verdict" aria-live="polite">${verdict(fix, o)}</p></div>
</div>
<div class="fr-record"><p class="fr-head">Recorded with this fix, 30,000 interrupts each</p><ul data-part="record">${recordHtml(fix)}</ul></div>`;
}
