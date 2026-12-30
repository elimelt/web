// Markup for the filter and the table of its answers.
import { esc } from "#lib/format.ts";
import { trial, type Row } from "./model.ts";

const row = (r: Row): string => {
  const cls = r.verdict ? (r.ok ? "ok" : "no") : "";
  return `<tr class="${cls}"><th scope="row"><code>${esc(r.text)}</code>${r.by ? ` <small>by ${r.by}</small>` : ""}</th><td>${r.nr > 1e6 ? "bit 30 + " + (r.nr - 0x40000000) : r.nr}</td><td class="verdict">${r.verdict || "–"}</td><td>${/^\d/.test(r.cost) ? `${r.cost}<span class="unit"> run</span>` : r.cost || "–"}</td></tr>`;
};

export function results(source: string): { rows: string; error: string; status: string } {
  const { program, rows } = trial(source);
  const e = program.error;
  return {
    rows: rows.map(row).join(""),
    error: e ? `Line ${e.line}: ${esc(e.text)}.` : "",
    status: e ? "" : `${program.insns.length} instruction${program.insns.length === 1 ? "" : "s"}, ${rows.filter((r) => r.ok).length} of ${rows.length} calls allowed.`,
  };
}

export function render(source: string): string {
  const r = results(source);
  return `<div class="edit"><label for="seccomp-source">The filter</label>
<textarea id="seccomp-source" name="source" rows="13" maxlength="20000" spellcheck="false" autocapitalize="off" autocomplete="off" disabled>${esc(source)}</textarea>
<p class="status" data-part="status" aria-live="polite">${r.status}</p></div>
<table><thead><tr><th scope="col">Call</th><th scope="col">Number</th><th scope="col">Answer</th><th scope="col">Instructions run</th></tr></thead><tbody data-part="rows">${r.rows}</tbody></table>`;
}
