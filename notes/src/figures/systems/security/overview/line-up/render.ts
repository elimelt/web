// Markup for the line-up: what was typed, what to type next, and the setups
// that are left, grouped by the check that would have refused.

import { esc } from "#lib/format.ts";
import { type Case, CASES, type Command, COMMANDS, ROWS, SUSPECTS, type Suspect, behind, needed, open, refuser, suspects } from "./model.ts";

export const TYPED: Record<Command | Suspect, string> = {
  cat: "cat d/f",
  stat_d: "stat -c %a d",
  stat_f: "stat -c %a d/f",
  readme: "cat readme",
  status: "grep status",
  filter: "restart without the filter",
  dir: "chmod 755 d",
  name: "echo hello > d/f",
  mode: "chmod 644 d/f",
  landlock: "restart outside the box",
};
const NAME: Record<Suspect, string> = { filter: "Filter", dir: "Directory", name: "No such name", mode: "File’s mode", landlock: "Landlock" };
const SAID: Record<Suspect, string> = { filter: "the filter", dir: "the directory", name: "a missing file", mode: "the file’s mode", landlock: "Landlock" };

const WORDS = ["None", "One", "Two", "Three", "Four"];
const words = (names: string[], last: string): string => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(", ")} ${last} ${names.at(-1)}`);
const said = (who: (Suspect | null)[]): string[] => SUSPECTS.filter((s) => who.includes(s)).map((s) => SAID[s]);

export function logHtml(c: Case): string {
  return c.log
    .map(({ did, answer }) => {
      const byRoot = (SUSPECTS as string[]).includes(did) || did === "status";
      const typed = did === "status" ? "grep -E 'Uid|CapEff|Seccomp' /proc/$PID/status" : TYPED[did];
      const line = did === "filter" || did === "landlock" ? `<span class="lu-aside">(${typed})</span>` : `<span class="lu-prompt">${byRoot ? "#" : "$"}</span> ${esc(typed)}`;
      const bad = /ermitted|denied|No such/.test(answer);
      return `<li${byRoot ? ' class="lu-root"' : ""}><span class="lu-typed">${line}</span>${answer ? `<span class="${bad ? "lu-bad" : "lu-out"}">${esc(answer)}</span>` : ""}</li>`;
    })
    .join("");
}

export function verdictHtml(c: Case): string {
  const who = suspects(c.possible);
  const last = c.log.at(-1)!;
  if (who.length === 1 && who[0] === null) {
    const n = c.log.filter((l) => (SUSPECTS as string[]).includes(l.did)).length;
    const least = needed(c.first);
    return `<b>It opens</b>, after ${n} ${n === 1 ? "repair" : "repairs"}.${n > least ? ` ${WORDS[least]} would have done.` : n > 1 ? " Fewer wouldn’t have done." : ""}`;
  }
  const names = said(who);
  if (names.length > 1) return `It was ${words(names, "or")}. <span class="lu-count">${c.possible.length} of 72 setups fit.</span>`;
  const only = who[0]!;
  const next = behind(c.possible, only);
  const more = said(next);
  const lead = `<b>It was ${SAID[only]}.</b>`;
  if (!more.length) return `${lead} Nothing else is in the way.`;
  if (!next.includes(null)) return `${lead} Behind it waits another refusal: ${words(more, "or")}.`;
  const seen = last.did === "cat" && c.log.length === 1 ? "The message doesn’t say" : "No answer so far says";
  return `${lead} ${seen} whether ${words(more, "or")} would refuse next.`;
}

const describe = (i: number): string => {
  const s = ROWS[i];
  const caller = { user: "uid 1000", reader: "uid 1000 with CAP_DAC_READ_SEARCH", root: "root" }[s.caller];
  return `${caller}, d ${s.dir}, f ${s.file}${s.filter ? ", filter" : ""}${s.landlock ? ", Landlock" : ""}`;
};

export function boardHtml(c: Case, live: boolean): string {
  const left = new Set(c.possible);
  const off = live ? "" : " disabled";
  const row = (s: Suspect | null): string => {
    const all = ROWS.map((_, i) => i).filter((i) => refuser(ROWS[i]) === s);
    const n = all.filter((i) => left.has(i)).length;
    const cells = all.map((i) => `<i${left.has(i) ? ' class="on"' : ""} title="${describe(i)}"></i>`).join("");
    const name = s ? NAME[s] : "Nobody: it opens";
    const button = s ? `<button type="button" name="fix" value="${s}"${off}>${esc(TYPED[s])}</button>` : "";
    return `<li class="lu-row${n ? "" : " lu-out-of-it"}"><span class="lu-name">${name}</span><span class="lu-cells" role="img" aria-label="${n} of ${all.length} setups left">${cells}</span>${button}</li>`;
  };
  return [...SUSPECTS, null].map(row).join("");
}

export function render(): string {
  const c = open(CASES[0]);
  const cases = CASES.map((i, n) => `<button type="button" name="case" value="${n}" aria-pressed="${n === 0}" disabled>${n + 1}&ensp;${ROWS[i].cat}</button>`).join("");
  const commands = COMMANDS.map((k) => `<button type="button" name="ask" value="${k}" disabled>${esc(TYPED[k])}</button>`).join("");
  return `<div class="lu-cases" role="group" aria-label="Case">${cases}<button type="button" name="case" value="new" aria-pressed="false" disabled>another</button></div>
<ol class="lu-log" data-part="log" tabindex="0" aria-label="What was typed" aria-live="polite">${logHtml(c)}</ol>
<div class="lu-ask" role="group" aria-label="Ask"><span>Ask</span>${commands}</div>
<p class="lu-verdict" data-part="verdict" aria-live="polite">${verdictHtml(c)}</p>
<div class="lu-head"><span>Refused by</span><span>setups that fit</span><span>Repair, then <code>cat</code> again</span></div>
<ul class="lu-board" data-part="board">${boardHtml(c, false)}</ul>`;
}
