import { esc } from "#lib/format.ts";
import { COMMANDS, left, NOT_CACHED, play, TRIP, type Session } from "./shell.ts";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function linesHtml(s: Session): string {
  return s.lines
    .map((l, i) => {
      const recs = l.recs.map((r) =>
        r.goneAt === undefined
          ? `<span class="dl-rec"><b>${r.op}</b> ${esc(r.what)}</span>`
          : `<span class="dl-rec dl-gone"><s><b>${r.op}</b> ${esc(r.what)}</s> <span class="dl-by">cancelled by ${r.goneAt + 1}</span></span>`,
      );
      if (l.unlogged) recs.unshift(`<span class="dl-rec dl-gone"><s><b>${l.unlogged.op}</b> ${esc(l.unlogged.what)}</s> <span class="dl-by">not logged: created offline</span></span>`);
      if (l.error) recs.push(`<span class="dl-err">${esc(l.error)}</span>`);
      else if (!recs.length) recs.push(`<span class="dl-note">${l.note ?? ""}</span>`);
      return `<li><span class="dl-n">${i + 1}</span><code class="dl-cmd">${esc(l.text)}</code><span class="dl-recs">${recs.join("")}</span><button type="button" class="dl-x" data-line="${i}" aria-label="Remove command ${i + 1}, ${esc(l.text)}" disabled>×</button></li>`;
    })
    .join("");
}

export function sumHtml(s: Session): string {
  const l = left(s);
  const files = l.filter((r) => r.op === "store").length;
  if (!l.length) return s.full ? `<b>Nothing to send.</b> All ${plural(s.full, "record")} cancelled.` : "<b>Nothing to send.</b>";
  return `<b>To send: ${plural(l.length, "record")}</b> and the contents of ${plural(files, "file")}. Without cancelling, ${plural(s.full, "record")}.`;
}

export function render(): string {
  const s = play(TRIP);
  return `<p class="dl-have">Cached on the laptop: <code>notes.txt</code> <code>todo.txt</code> <code>old.txt</code>. Only on the server: <code>${NOT_CACHED}</code></p>
<div class="dl-head" aria-hidden="true"><span>Command</span><span>Records Coda logs</span></div>
<ol class="dl-lines" data-part="lines">${linesHtml(s)}</ol>
<form class="dl-form"><label for="dl-in">$</label><input id="dl-in" name="cmd" type="text" value="" placeholder="rm plan.txt" aria-label="Next command: ${COMMANDS.join(", ")}" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" maxlength="60" disabled><button type="submit" name="run" disabled>Run</button></form>
<p class="dl-sum" data-part="sum" aria-live="polite">${sumHtml(s)}</p>`;
}
