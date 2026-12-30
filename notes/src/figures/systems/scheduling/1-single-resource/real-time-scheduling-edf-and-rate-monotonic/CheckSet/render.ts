import { esc } from "#lib/format.ts";
import { check, parse, type Verdict } from "./model.ts";

const WORDS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight"];

/** Long runs of estimates keep their beginning and end. */
const steps = (s: number[]): string => (s.length > 7 ? [...s.slice(0, 4), "…", ...s.slice(-2)] : s).join(", ");

function verdict(v: Verdict): string {
  const pc = (u: number) => `${(u * 100).toFixed(1)}%`;
  // 100.04% must not read "100.0%" beside a verdict that EDF misses.
  const now = v.load > 1 + 1e-9 && v.load < 1.0005 ? "just over 100%" : pc(v.load);
  const n = WORDS[v.rows.length];
  const where = v.load <= v.bound + 1e-12 ? `within the ${pc(v.bound)} that is always safe for ${n}` : `above the ${pc(v.bound)} that is always safe for ${n}`;
  const yes = (ok: boolean) => (ok ? '<b class="cs-ok">always on time</b>' : '<b class="cs-late">misses</b>');
  return `<p>Load ${now}, ${where}.</p><p>Shorter period first: ${yes(v.fixed)}. Nearer deadline first: ${yes(v.edf)}.</p>`;
}

export function result(text: string): string {
  const { tasks, problem } = parse(text);
  if (problem) return `<p class="cs-problem">${esc(problem)}</p>`;
  const v = check(tasks);
  const rows = v.rows
    .map((r) => `<tr><td>${r.task.c}/${r.task.t}</td><td>${steps(r.steps)}</td><td class="${r.ok ? "" : "cs-late"}">${r.ok ? `done by ${r.steps[r.steps.length - 1]}` : `past ${r.task.t}`}</td></tr>`)
    .join("");
  return `<table><thead><tr><th>Task</th><th>Length of the window</th><th>At worst</th></tr></thead><tbody>${rows}</tbody></table>${verdict(v)}`;
}

export const render = (text: string): string =>
  `<label class="cs-in"><span>Your tasks</span><textarea name="set" rows="4" spellcheck="false" autocomplete="off" disabled>${esc(text)}</textarea></label>
<div class="cs-out" data-part="out" aria-live="polite">${result(text)}</div>`;
