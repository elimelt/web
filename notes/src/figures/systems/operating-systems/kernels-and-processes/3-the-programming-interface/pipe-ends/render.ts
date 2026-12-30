// Markup for the pipe: a row for each process, a wire down from each end of
// the pipe, a dot on the wire for every descriptor, and two terminals below.

import { ENDS, fewest, NAMES, ROWS, run, SPARES, type End, type Pipeline, type Row, type Spare } from "./model.ts";

const LABEL: Record<Row, string> = { shell: "the shell", left: "ls or yes", right: "wc or head" };
const VAR: Record<End, string> = { write: "p[1]", read: "p[0]" };
const COMMAND: Record<Pipeline, string> = { ls: "ls dir | wc -l", yes: "yes | head -n1" };
/** The descriptor each program really uses. It stays. */
const FIXED: Partial<Record<Spare, string>> = { "left-write": "stdout", "right-read": "stdin" };

/** The open spares that keep a pipeline from finishing. */
export function blocking(open: ReadonlySet<Spare>): Set<Spare> {
  const ends = [...run("ls", open).holders.map((r): Spare => `${r}-write`), ...run("yes", open).holders.map((r): Spare => `${r}-read`)];
  return new Set(ends.filter((s) => open.has(s)));
}

const cell = (r: Row, e: End, marked: ReadonlySet<Spare>): string => {
  const id: Spare = `${r}-${e}`;
  const fixed = FIXED[id] ? `<span class="pe-end pe-fixed"><i></i>${FIXED[id]}</span>` : "";
  return `<div class="pe-cell">${fixed}<button type="button" class="pe-end${marked.has(id) ? " pe-blocks" : ""}" data-spare="${id}" role="switch" aria-checked="true" aria-label="${LABEL[r]}, ${VAR[e]}, the ${e} end, open" disabled><i></i><code>${VAR[e]}</code> <span>open</span></button></div>`;
};

/** What ps would show of the processes that are left. */
function sleepers(p: Pipeline, gone: Row[]): string {
  const name = (r: Row) => (r === "shell" ? NAMES[p][r] : `<code>${NAMES[p][r]}</code>`);
  const call: Record<Row, string> = { shell: "wait", left: "write", right: "read" };
  if (gone.length === ROWS.length) return `${name("left")} and ${name("right")} have ended.`;
  const left = ROWS.filter((r) => !gone.includes(r)).reverse();
  return left.map((r) => `${name(r)} sleeps in <code>${call[r]}</code>`).join(", ") + ".";
}

export function terminal(p: Pipeline, open: ReadonlySet<Spare>): string {
  const o = run(p, open);
  const lines = [`<span class="pe-prompt">$</span> ${COMMAND[p]}`, ...(o.out ? [o.out] : []), `${o.hung ? "" : '<span class="pe-prompt">$</span> '}<b class="pe-cursor"></b>`];
  return `<pre>${lines.join("\n")}</pre><p><strong class="${o.hung ? "pe-hung" : "pe-done"}">${o.hung ? "Hangs" : "Finishes"}</strong> ${sleepers(p, o.gone)}</p>`;
}

const WORDS = ["no", "one", "two", "three", "four", "five", "six"];
const LEAST = fewest();

export function score(open: ReadonlySet<Spare>): string {
  const closes = SPARES.length - open.size;
  const count = `${WORDS[closes][0].toUpperCase()}${WORDS[closes].slice(1)} close${closes === 1 ? "" : "s"}.`;
  if (run("ls", open).hung || run("yes", open).hung) return `${count} The ends in red keep a pipeline from finishing.`;
  return `${count} Both pipelines finish. ${closes > LEAST ? `${WORDS[LEAST][0].toUpperCase()}${WORDS[LEAST].slice(1)} closes are enough.` : "That is the fewest closes for which they do."}`;
}

export function render(): string {
  const open = new Set(SPARES);
  const marked = blocking(open);
  return `<div class="pe-grid">
<div class="pe-row pe-pipe"><div></div><div><span>write end</span><i aria-hidden="true"></i></div><div><span>read end</span></div></div>
${ROWS.map((r) => `<div class="pe-row"><div class="pe-who">${LABEL[r]}</div>${ENDS.map((e) => cell(r, e, marked)).join("")}</div>`).join("\n")}
</div>
<div class="pe-terms"><div data-part="ls">${terminal("ls", open)}</div><div data-part="yes">${terminal("yes", open)}</div></div>
<p class="pe-score" data-part="score" aria-live="polite">${score(open)}</p>`;
}
