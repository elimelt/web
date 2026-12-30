// Markup for the letters and the replayed commands.
import { esc } from "#lib/format.ts";
import { LETTERS, line, look, THINGS, type State } from "./model.ts";

export function rows(s: State): string {
  return look(s).rows.map((r) => {
    const cls = r.ok ? "ok" : r.why ? "no" : "off";
    return `<tr class="${cls}"><th scope="row"><code>${esc(r.command)}</code></th><td>${r.ok ? "works" : esc(r.why) || "not run"}</td></tr>`;
  }).join("");
}

export function status(s: State): string {
  const { refused, rows: r } = look(s);
  const cmd = line(s);
  const said = refused ? `<b>${esc(refused)}</b>` : `${r.filter((x) => x.ok).length} of ${r.length} commands work`;
  return `<code>$ ${cmd || "(no unshare: a plain shell)"}</code> <span>${said}</span>`;
}

/** Whether each kind of namespace is new or the host’s, for the caption under a letter. */
export const owner = (s: State, l: string): string => (s.user && s.letters.includes(l) ? "new" : "the host’s");

export function render(s: State): string {
  const key = (id: string, name: string, thing: string, whose: string, on: boolean) =>
    `<button type="button" data-letter="${id}" aria-pressed="${on}" disabled><b>${name}</b><span>${thing}</span><i data-whose>${whose}</i></button>`;
  return `<div class="letters" role="group" aria-label="Letters given to unshare">${key("U", "Ur", "user IDs, as root", s.user ? "new" : "the host’s", s.user)}${LETTERS.map((l) => key(l, l, THINGS[l], owner(s, l), s.letters.includes(l))).join("")}</div>
<p class="line" data-part="line" aria-live="polite">${status(s)}</p>
<table><thead><tr><th scope="col">Command</th><th scope="col">Result</th></tr></thead><tbody data-part="rows">${rows(s)}</tbody></table>`;
}
