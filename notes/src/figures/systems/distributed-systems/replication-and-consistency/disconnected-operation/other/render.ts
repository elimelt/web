import { esc } from "#lib/format.ts";
import { CHANGES, coda, git } from "./model.ts";

export const START = "draft";

const code = (s: string) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");
const mark = (ok: boolean) => `<span class="ol-${ok ? "ok" : "no"}">${ok ? "passes" : "stops"}</span>`;

export function detailHtml(key: string): string {
  const c = coda(key);
  const g = git(key);
  const steps = c.steps
    .map((s) => {
      const state = s.ok === undefined ? "wait" : s.ok ? "ok" : "no";
      return `<li class="ol-s-${state}"><i aria-hidden="true">${s.ok === undefined ? "" : s.ok ? "✓" : "✗"}</i><span><b>${s.op}</b> ${esc(s.what)}${s.why ? ` <em>${s.why}</em>` : ""}</span></li>`;
    })
    .join("");
  const end = c.ok ? "All five records are applied." : "None of the five is applied. The failed record is marked for repair.";
  return `<div><p class="ol-t">Model of Coda replaying the log</p><ol class="ol-steps">${steps}</ol><p class="ol-end">${end}</p></div>
<div><p class="ol-t"><code>git merge</code></p><pre>${esc(g.mergeSays.join("\n"))}</pre><p class="ol-t"><code>git rebase</code></p><pre>${esc(g.rebaseSays.join("\n"))}</pre></div>`;
}

export function render(): string {
  const rows = CHANGES.map((c) => {
    const g = git(c.key);
    return `<label class="ol-row"><input type="radio" name="ol-change" value="${c.key}"${c.key === START ? " checked" : ""} disabled><span class="ol-what">${code(c.text)}</span>${mark(coda(c.key).ok)}${mark(g.merge)}${mark(g.rebase)}</label>`;
  }).join("");
  return `<fieldset><legend>Change sent first by the other laptop</legend>
<div class="ol-row ol-head" aria-hidden="true"><span></span><span></span><span>Coda</span><span>merge</span><span>rebase</span></div>${rows}</fieldset>
<div class="ol-detail" data-part="detail" aria-live="polite">${detailHtml(START)}</div>`;
}
