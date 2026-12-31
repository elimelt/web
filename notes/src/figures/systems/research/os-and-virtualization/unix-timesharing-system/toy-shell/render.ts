// Markup of the shell and its terminal. All of it is made from one session,
// so the page can be built finished and redrawn after each edit.

import { esc } from "#lib/format.ts";
import { type Built, build, can, FEATURES, play, type Session } from "./model.ts";
import { type Call, type Proc } from "./unix.ts";
import { added, VERSIONS } from "./versions.ts";

const WORDS = /(\/\/.*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|\b(break|char|const|continue|do|else|for|if|int|return|sizeof|void|while)\b/g;

/** The code with its words coloured and its new lines marked, to lie under the text area. */
export function paint(source: string): string {
  const news = added(source);
  return source
    .split("\n")
    .map((l, i) => {
      let out = "";
      let at = 0;
      for (const m of l.matchAll(WORDS)) {
        out += esc(l.slice(at, m.index));
        out += m[3] ? `<b>${m[3]}</b>` : m[1] ? `<i>${esc(m[1])}</i>` : `<u>${esc(m[0])}</u>`;
        at = m.index + m[0].length;
      }
      out += esc(l.slice(at));
      const indent = /^\s*/.exec(l)![0].length;
      return news.has(i + 1) && l.trim() ? `${l.slice(0, indent)}<mark>${out.slice(indent)}</mark>` : out;
    })
    .join("\n");
}

/** A row for each line: who ran it, and its number. */
export function gutter(source: string, s: Session | null, wrong = 0): string {
  return source
    .split("\n")
    .map((_, i) => {
      const n = i + 1;
      const who = [s?.shell.has(n) ? "the shell" : "", s?.child.has(n) ? "the new process" : ""].filter(Boolean).join(" and ");
      return `<span${n === wrong ? ' class="ts-wrong"' : ""}${who ? ` title="Run by ${who}"` : ""}><i class="ts-s${s?.shell.has(n) ? " on" : ""}"></i><i class="ts-c${s?.child.has(n) ? " on" : ""}"></i><em>${n}</em></span>`;
    })
    .join("");
}

const call = (c: Call): string => {
  const bad = c.ret === "-1";
  const to = (r: string): string => ` <span class="ts-ret">→ ${r === "-1" ? "−1" : esc(r)}</span>`;
  const cls = bad ? ' class="ts-bad"' : "";
  if (c.name === "read" || c.name === "write") return `<li${cls}>${c.name} ${esc(c.args)}</li>`;
  if (c.name === "exec") return `<li class="ts-exec">exec ${esc(c.args)}</li>`;
  if (c.name === "fault") return '<li class="ts-bad">fault</li>';
  const shows = bad || ["fork", "wait", "creat", "open", "dup", "pipe", "chdir"].includes(c.name);
  return `<li${cls}>${esc(c.name.replace(/^_/, ""))}${c.args ? ` ${esc(c.args)}` : ""}${shows ? to(c.ret) : ""}</li>`;
};

function row(p: Proc, first: boolean): string {
  const at = p.calls.findLastIndex((c) => c.name === "exec");
  const program = at >= 0 && p.ran !== "sh";
  // Of a program only the descriptors it reads and writes are of interest.
  const mine = program ? p.calls.slice(0, at + 1) : p.calls;
  const its = program ? [...new Set(p.calls.slice(at + 1).filter((c) => ["read", "write"].includes(c.name) && Number(c.args) < 3).map((c) => `${c.name} ${c.args}`))] : [];
  const most = 24;
  const more = mine.length > most ? `<li>… ${mine.length - most} more</li>` : "";
  return `<div class="ts-proc"><dt><i class="${first ? "ts-s" : "ts-c"} on"></i>${p.pid} ${esc(p.name)}</dt><dd><ol>${mine.slice(0, most).map(call).join("")}${more}${its.map((x) => `<li class="ts-its">${x}</li>`).join("")}</ol></dd></div>`;
}

/** What the marks and the calls belong to, for both captions. */
export const during = (s: Session): string => (s.last === null ? "before the first command" : s.last.trim() ? `for <code>${esc(s.last)}</code>` : "for an empty line");

export function calls(s: Session): string {
  const most = 8;
  return `<p>System calls made ${during(s)}, by process</p><dl>${s.procs.slice(0, most).map((p, i) => row(p, i === 0)).join("")}</dl>${s.procs.length > most ? `<p>and ${s.procs.length - most} more processes</p>` : ""}`;
}

/** The last prompt is the input's own, when the screen ends with one. */
export function screen(s: Session): { text: string; prompt: boolean } {
  const prompt = s.screen.endsWith("% ") && !s.dead && !s.halted;
  const text = prompt ? s.screen.slice(0, -2) : s.screen;
  return { text: text.length > 8000 ? `…${text.slice(-8000)}` : text, prompt };
}

const list = (l: string[]): string => l.join(" and ");
export function note(s: Session): string {
  if (s.halted) return s.halted;
  if (s.report.stuck) return `Every process is waiting (${s.report.stuck}), so the command was interrupted.`;
  if (s.dead) return "The shell has ended.";
  if (s.report.running.length) return `The prompt returned at once, and ${list(s.report.running)} continued in the background.`;
  if (s.report.prompt) return `The prompt returned after ${Number(s.report.prompt.toFixed(1))} s.`;
  return "";
}

export function tape(text: string): string {
  if (!text) return "";
  const shown = [...text.slice(-36)];
  const step = 9;
  const holes = shown
    .map((c, x) => {
      const code = c.charCodeAt(0);
      const cx = 10 + x * step;
      let out = `<circle class="ts-feed" cx="${cx}" cy="${10 + 3 * 7 + 3.5}" r="1"/>`;
      for (let b = 0; b < 8; b++) if ((code >> b) & 1) out += `<circle cx="${cx}" cy="${10 + b * 7 + (b > 3 ? 1.5 : 0)}" r="2.4"/>`;
      return `${out}<text x="${cx}" y="80">${c === "\n" ? "↵" : esc(c)}</text>`;
    })
    .join("");
  const w = 20 + (shown.length - 1) * step;
  return `<p>Punched by <code>/dev/ppt</code></p><svg viewBox="0 0 ${w} 84" style="max-width:${w * 1.15}px" role="img" aria-label="Paper tape with the text ${esc(text.slice(-36).replace(/\n/g, ", "))}"><rect width="${w}" height="70" y="1"/>${holes}</svg>`;
}

export const tries = (ok: boolean[]): string =>
  FEATURES.map((f, i) => `<button type="button" data-line="${esc(f.line)}" aria-label="Type ${esc(f.line)}, which ${ok[i] ? "works" : "doesn’t work in this version"}" class="${ok[i] ? "ts-ok" : ""}"><span aria-hidden="true">${ok[i] ? "✓" : "–"}</span> <code>${esc(f.line)}</code></button>`).join("");

export const START = { source: VERSIONS.out, lines: ["ls >there", "cat there"] };

export function render(): string {
  const b = build(START.source) as Built & { error: null };
  const s = play(b.prog!, START.lines);
  const { text } = screen(s);
  const rows = START.source.split("\n").length;
  return `<div class="ts-code">
<p class="ts-key">Lines run <span class="ts-during" data-part="last">${during(s)}</span> by <span><i class="ts-s on"></i>the shell</span> <span><i class="ts-c on"></i>the new process</span></p>
<div class="ts-edit"><div class="ts-gutter" data-part="gutter" aria-hidden="true">${gutter(START.source, s)}</div><div class="ts-text"><pre aria-hidden="true" data-part="paint">${paint(START.source)}</pre><textarea name="source" rows="${rows}" aria-label="The shell, in C" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" readonly>${esc(START.source)}</textarea></div></div>
<p class="ts-said"><span data-part="said" role="status"></span> <span data-part="back"></span></p>
</div>
<div class="ts-side">
<div class="ts-tries" data-part="tries">${tries(can(b.prog!))}</div>
<div class="ts-term"><button type="button" class="ts-clear" data-part="clear" disabled>clear</button><pre data-part="screen" tabindex="0" role="log" aria-label="Terminal">${esc(text)}</pre><form data-part="form"><label><span data-part="prompt">%&nbsp;</span><input name="line" aria-label="Type a line to the shell" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" enterkeyhint="go" maxlength="200" disabled></label></form></div>
<p class="ts-note" data-part="note" role="status">${esc(note(s))}</p>
<div class="ts-calls" data-part="calls">${calls(s)}</div>
<div class="ts-tape" data-part="tape">${tape(s.tape)}</div>
</div>`;
}
