// Markup for the contest: the reader's struct, what the program becomes on
// it, the object's bytes, and what the program prints.

import { count, esc } from "#lib/format.ts";
import { COMPILED, HZ, type Leaf, type Program, type Result, SECONDS, STATES, type State, TICKS, beyond, play, seconds } from "./model.ts";

/** What the kernel prints when the program is refused, recorded from Linux 6.18. */
export const MESSAGE = "failed to resolve CO-RE relocation <byte_off> [5] struct task.utime (0:2 @ offset 16)";

const code = (s: string): string => `<code>${esc(s)}</code>`;
const plural = (n: number, one: string): string => `${count(n)} ${one}${n === 1 ? "" : "s"}`;
const list = (xs: string[]): string => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);

export function verdictHtml(r: Result): string {
  const printed = r.value === null ? "" : `It prints <b>${seconds(r.value)} s</b>`;
  const bad = `<b class="cc-bad">Loaded, and wrong.</b> ${printed} for a process that has used ${SECONDS}.`;
  const refused = (why: string) => `<b>Not loaded.</b> ${why}<span class="cc-message">${esc(MESSAGE)}</span>`;
  const own = r.utime?.bits ?? 0;
  const others = r.window ? r.leaves.filter((l) => !l.isUtime && l.bits && l.bit < r.window![1] * 8 && l.bit + l.bits > r.window![0] * 8) : [];
  const names = [...new Set(others.map((l) => l.path.split("[")[0]))].slice(0, 3).map(code);
  const past = r.window !== null && r.window[1] > r.size;
  const bits = own % 8 ? `${own} bits` : plural(own / 8, "byte");
  switch (r.cause) {
    case "right":
      return `<b class="cc-good">Loaded, and right.</b> ${printed}. ${r.hole!.offset === COMPILED.offset ? `${code("utime")} is at the offset the program was compiled with.` : `libbpf found ${code("utime")} at byte ${count(r.hole!.offset)} and wrote that over the ${COMPILED.offset}.`}${r.hole!.right && r.window![1] - r.window![0] === r.hole!.size ? " It also wrote the field’s width." : ""}`;
    case "lucky":
      return `<b class="cc-good">Loaded, and right only because the extra bits are zero.</b> ${printed}. ${code("utime")} has ${bits}, and the program read 8 bytes.`;
    case "width":
      return `${bad} ${code("utime")} has ${bits}, but the program read 8 bytes${names.length ? `, including ${list(names)}` : ", past the end of the struct"}${names.length && past ? " and memory past the struct" : ""}.`;
    case "bits":
      return `${bad} ${code("utime")} is ${own} bits of a word, and the program read all 64${names.length ? `, including ${list(names)}` : ""}.`;
    case "unit":
      return `${bad} It read the right bytes. The unit of ${code("utime")} has changed, and types don’t record units.`;
    case "overflow":
      return `<b class="cc-bad">Loaded, and wrong.</b> The program read the field correctly, but a ${bits.replace(" ", "-").replace(/s$/, "")} ${code("utime")} can’t hold the kernel’s own count.`;
    case "no-struct":
      return refused(`The kernel has no ${code("struct task")}.`);
    case "no-field": {
      const moved = r.leaves.find((l) => l.path.endsWith(".utime"));
      return refused(moved ? `There is a ${code(moved.path)}, but the program asks for ${code("task.utime")}.` : `The kernel’s ${code("struct task")} has no ${code("utime")}.`);
    }
    case "no-match":
      return refused(`The kernel’s ${code("utime")} is ${{ ptr: "a pointer", array: "an array", enum: "an enum", struct: "a struct", union: "a union", float: "a floating-point number" }[r.type!.kind as string]}, and the program was compiled to read an integer.`);
  }
}

const hole = (was: number, now: number | null): string =>
  now === null ? `<s>${was}</s> <b class="cc-none">?</b>` : was === now ? `<b>${was}</b>` : `<s>${count(was)}</s> <b>${count(now)}</b>`;

export function programHtml(r: Result, program: Program): string {
  const h = r.hole;
  const line = (text: string) => `<span class="cc-line">${text}</span>`;
  const out = [line(`at    = ${hole(COMPILED.offset, h && h.offset)}`)];
  if (program === "plain") out.push(line("bytes = read(task + at, 8)"));
  else {
    out.push(line(`bytes = read(task + at, ${hole(COMPILED.size, h && h.size)})`));
    out.push(line(`bytes = bytes &lt;&lt; ${hole(COMPILED.left, h && h.left)}`));
    out.push(line(`bytes = bytes &gt;&gt; ${hole(COMPILED.right, h && h.right)}`));
  }
  out.push(line(`print(bytes / ${HZ})`));
  return out.join("");
}

const ROW = 8;
const MOST_ROWS = 12;

/** Which rows of eight to draw: all of a small object, or its start and what is read. */
function rowsOf(r: Result): (number | null)[] {
  const end = Math.max(r.size, r.window?.[1] ?? 0);
  const n = Math.ceil(end / ROW);
  if (n <= MOST_ROWS) return Array.from({ length: n }, (_, i) => i);
  const keep = new Set([0, 1, 2]);
  const at = r.window ? Math.floor(r.window[0] / ROW) : 3;
  for (let i = at - 2; i <= at + 3; i++) if (i >= 0 && i < n) keep.add(i);
  const out: (number | null)[] = [];
  let last = -1;
  for (const i of [...keep].sort((a, b) => a - b)) {
    if (i > last + 1) out.push(null);
    out.push(i);
    last = i;
  }
  if (last < n - 1) out.push(null);
  return out;
}

const overlaps = (l: Leaf, from: number, to: number): number => Math.max(0, Math.min(l.bit + l.bits, to * 8) - Math.max(l.bit, from * 8));

export function memoryHtml(r: Result): string {
  const rows = rowsOf(r).map((row) => {
    if (row === null) return `<li class="cc-gap">⋮</li>`;
    let cells = "";
    for (let at = row * ROW; at < (row + 1) * ROW; at++) {
      const inside = at < r.size;
      const read = r.window && at >= r.window[0] && at < r.window[1];
      if (!inside && !read) {
        cells += `<span class="cc-cell cc-off"></span>`;
        continue;
      }
      const mine = r.utime && inside ? overlaps(r.utime, at, at + 1) : 0;
      // The highest bit is the leftmost digit's, so the tint starts from there.
      const top = mine ? Math.min(r.utime!.bit + r.utime!.bits, at * 8 + 8) - at * 8 : 0;
      const tint = mine && mine < 8 ? ` style="--from:${(8 - top) * 12.5}%;--to:${(8 - top + mine) * 12.5}%"` : "";
      const cls = ["cc-cell", mine === 8 ? "cc-utime" : mine ? "cc-part" : "", read ? "cc-read" : "", read && at === r.window![0] ? "cc-first" : "", read && at === r.window![1] - 1 ? "cc-last" : "", inside ? "" : "cc-past"].filter(Boolean).join(" ");
      cells += `<span class="${cls}"${tint}>${beyond(r.bytes, at).toString(16).padStart(2, "0")}</span>`;
    }
    const names = [...new Set(r.leaves.filter((l) => overlaps(l, row * ROW, (row + 1) * ROW)).map((l) => l.path.replace(/\[.*$/, "")))];
    const label = names.length > 3 ? `${names.slice(0, 2).join(", ")}, …` : names.join(", ");
    return `<li><span class="cc-at">${count(row * ROW)}</span><span class="cc-cells">${cells}</span><span class="cc-names">${esc(label) || "<i>empty</i>"}</span></li>`;
  });
  return `<ol class="cc-rows">${rows.join("")}</ol>`;
}

export function render(state: State = STATES.start): string {
  const r = play(state.source, BigInt(state.perTick), state.program);
  const choice = (value: Program, text: string) =>
    `<label><input type="radio" name="program" value="${value}"${state.program === value ? " checked" : ""} disabled><span>${text}</span></label>`;
  return `<div class="cc-kernel"><label class="cc-title" for="cc-source">The kernel’s struct (editable)</label>
<textarea id="cc-source" name="source" rows="${state.source.split("\n").length}" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" disabled>${esc(state.source)}</textarea>
<label class="cc-tick">${code("p->utime +=")} <input type="text" inputmode="numeric" name="tick" value="${state.perTick}" maxlength="12" spellcheck="false" autocomplete="off" aria-label="What each tick adds to utime" disabled><code>;</code> ${HZ} times a second</label></div>
<p class="cc-verdict" data-part="verdict" aria-live="polite">${verdictHtml(r)}</p>
<div class="cc-program"><p class="cc-title">The struct the program was compiled against</p>
<pre class="cc-old">struct task {
    int pid;
    long state;
    unsigned long utime;
    char comm[16];
};</pre>
<fieldset class="cc-choice"><legend>It reads</legend>${choice("plain", "8 bytes")}${choice("careful", "the field’s width")}</fieldset>
<div class="cc-code" data-part="patched">${programHtml(r, state.program)}</div></div>
<div class="cc-memory"><p class="cc-title">The task in the kernel’s memory, after ${SECONDS} s of CPU time (${count(TICKS)} ticks)</p>
<div data-part="memory">${memoryHtml(r)}</div>
<p class="cc-key"><i class="cc-utime"></i> ${code("utime")} <i class="cc-read cc-first cc-last"></i> what the program reads</p></div>`;
}
