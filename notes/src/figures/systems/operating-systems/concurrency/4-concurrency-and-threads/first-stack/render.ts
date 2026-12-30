// Markup for the first stack: ten words, two columns of radio buttons that
// place f and the saved stack pointer, and what became of the thread.

import { WORDS, run, type Outcome } from "./model.ts";

export interface State {
  f: number;
  sp: number;
  returns: boolean;
}
export const OPENING: State = { f: 2, sp: 8, returns: false };

const word = (i: number): string => (i === 1 ? "the top word" : `word ${i}`);

export function verdictHtml(s: State): string {
  const o = run(s.f, s.sp, s.returns);
  const lost = o.taken[s.f];
  const f = lost?.startsWith("pop") ? ` The address of <code>f</code> went into <code>${lost.slice(4)}</code>.` : "";
  switch (o.end) {
    case "fault":
      return `<b class="fs-bad">✗ f never starts.</b> <code>${o.at}</code> reads past the top of the stack, and the program crashes.${f}`;
    case "zero":
      return `<b class="fs-bad">✗ f never starts.</b> <code>ret</code> takes ${word(o.word!)}, which holds 0, and jumps to address 0.${f}`;
    case "printf":
      return `<b class="fs-bad">✗ f starts, then crashes inside printf.</b> <code>ret</code> took the right word, but it left <code>rsp</code> on a multiple of 16. Compiled functions assume that it is 8 bytes off one, as <code>call</code> leaves it, and <code>printf</code> depends on that to store 1.5.`;
    case "f returned":
      return `<b class="fs-bad">✗ f prints 1.5, then crashes.</b> Its own <code>ret</code> takes the next word up, ${word(o.word!)}. That holds 0, and the CPU jumps to address 0.`;
    case "works":
      return `<b class="fs-good">✓ f prints 1.5 and switches back to main.</b>`;
  }
}

export function takenHtml(s: State): string[] {
  const o: Outcome = run(s.f, s.sp, s.returns);
  const cells = Array.from({ length: WORDS + 1 }, (_, i) => (i ? (o.taken[i] ?? "") : o.end === "fault" ? `${o.at} ✗` : ""));
  if (o.end === "f returned") cells[o.word!] = "f’s own ret";
  return cells;
}

export function render(s: State = OPENING): string {
  const taken = takenHtml(s);
  const rows = Array.from({ length: WORDS }, (_, k) => {
    const i = k + 1;
    const radio = (name: "sp" | "f", label: string) =>
      `<label class="fs-${name}"><input type="radio" name="fs-${name}" value="${i}" aria-label="${label} ${word(i)}"${s[name] === i ? " checked" : ""} disabled><span></span></label>`;
    return `<li>${radio("sp", "sp points at")}${radio("f", "f goes into")}<code data-part="taken">${taken[i]}</code></li>`;
  }).join("");
  return `<pre class="fs-code"><code>void f(void) { printf("%.1f", 1.5); swap(&amp;f_sp, main_sp); }</code></pre>
<div class="fs-body"><div class="fs-stack">
<p class="fs-head"><span>saved sp</span><span>stack</span><span>taken by</span></p>
<p class="fs-past"><span></span><span>outside</span><code data-part="taken">${taken[0]}</code></p>
<ol>${rows}</ol></div>
<div class="fs-side"><p data-part="verdict" aria-live="polite">${verdictHtml(s)}</p>
<label class="fs-returns"><input type="checkbox" name="returns" disabled${s.returns ? " checked" : ""}> <span>Let <code>f</code> return instead of switching back</span></label></div></div>`;
}
