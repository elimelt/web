// Markup for the ping logs: a table a log, one column a second. What the view
// service can't see (writes, keys) is filled in once the reader has decided.

import { END, LOGS, NOW, missing, play, type Choice, type Log, type Run } from "./model.ts";

const NAMES = ["S1", "S2", "S3"];
export const BUTTONS: Record<Log, [Choice, string][]> = {
  a: [["promote", "Make S3 the primary"], ["wait", "Wait for S1"]],
  b: [["promote", "Make S3 the primary"], ["wait", "Wait for S1"]],
  c: [["promote", "Make S2 the primary"], ["wait", "Keep S1"]],
};

/** What came of a choice, from the run itself. */
export function outcome(log: Log, choice: Choice, r = play(log, choice)): string {
  const last = END - 1;
  const lost = missing(r, last);
  const first = r.acks.findIndex((ok, i) => ok && i >= NOW) + 1;
  if (log === "c") {
    if (choice === "wait") return `<b class="pl-bad">S1 answers “no such key” for ${lost} keys</b> that clients had saved. Its next ping says 1, and the log looks healthy again.`;
    return "<b>Nothing is lost.</b> S2 has every key, and copies them to S3 before it goes on.";
  }
  if (choice === "wait") {
    const from = r.acks.lastIndexOf(true, NOW - 1) + 2;
    return `<b>Nothing is lost.</b> S1 was only cut off and returns in second 13. No write was accepted from second ${from} to second ${first - 1}.`;
  }
  if (lost) return `<b class="pl-bad">${lost} keys are gone.</b> S3 had received only part of the copy, and starts empty. S1 still had all ${lost}, until it came back and was made the backup of S3.`;
  return "<b>Nothing is lost,</b> and S3 accepts writes at once. S1 was only cut off: it comes back as the backup.";
}

const cells = (n: number, f: (i: number) => string): string => Array.from({ length: n }, (_, i) => f(i)).join("");

export function tableHtml(log: Log, choice: Choice): string {
  const r: Run = play(log, choice);
  const shown = choice === "none" ? NOW : END;
  const now = (i: number) => (i === NOW ? " pl-now" : "");
  const spans: string[] = [];
  for (let i = 0; i < shown; ) {
    let j = i;
    while (j < shown && r.views[j].num === r.views[i].num && (j === i || j !== NOW)) j++;
    const again = i === NOW && r.views[i].num === r.views[i - 1].num;
    spans.push(`<th scope="colgroup" colspan="${j - i}" class="pl-view${now(i)}">${again ? "" : `view ${r.views[i].num}`}</th>`);
    i = j;
  }
  if (shown < END) spans.push(`<th colspan="${END - NOW}" class="pl-view pl-now pl-next">your turn</th>`);
  const told = r.acknowledged[END - 1].length;
  const rows = NAMES.map((name, s) => {
    const pings = cells(END, (i) => {
      if (i >= shown) return `<td class="pl-later${now(i)}"></td>`;
      const v = r.views[i];
      const role = v.primary === s ? "primary" : v.backup === s ? "backup" : "idle";
      const p = r.pings[s][i];
      return `<td class="${now(i).trim()}"><i class="pl-${role}${p === null ? " pl-silent" : ""}">${p ?? `<span class="pl-sr">no ping</span>`}</i></td>`;
    });
    const has = r.acknowledged[END - 1].filter((k) => r.holds[END - 1][s].has(k)).length;
    const keys = shown < END ? "" : r.pings[s][END - 1] === null ? "crashed" : `<b${has < told ? ' class="pl-bad"' : ""}>${has}</b><span class="pl-of"> of </span><span class="pl-slash">/</span>${told}`;
    return `<tr><th scope="row">${name}</th>${pings}<td class="pl-keys">${keys}</td></tr>`;
  }).join("");
  const writes = cells(END, (i) => `<td class="pl-w${now(i)}">${shown < END ? "" : r.acks[i] ? '<i class="pl-ok" title="accepted"></i>' : '<i class="pl-held" title="waiting"></i>'}</td>`);
  return `<table class="${shown < END ? "" : "pl-done"}"><thead><tr><td></td>${spans.join("")}<td class="pl-keys">${shown < END ? "" : "has keys"}</td></tr></thead><tbody>${rows}</tbody><tfoot><tr><th scope="row">${shown < END ? "" : "writes"}</th>${writes}<td></td></tr></tfoot></table>`;
}

export function render(): string {
  const logs = LOGS.map((log) => {
    const buttons = BUTTONS[log].map(([c, words]) => `<button type="button" name="choice" value="${log}:${c}" aria-pressed="false" disabled>${words}</button>`).join("");
    return `<section data-log="${log}" aria-label="Log ${log.toUpperCase()}"><h4>${log.toUpperCase()}</h4><div class="pl-body"><div data-part="table-${log}">${tableHtml(log, "none")}</div><div class="pl-turn"><div class="pl-buttons" role="group" aria-label="Your decision for log ${log.toUpperCase()}">${buttons}</div><p data-part="said-${log}" aria-live="polite"></p></div></div></section>`;
  }).join("");
  return `<p class="pl-key"><span><i class="pl-primary">1</i> primary</span><span><i class="pl-backup">1</i> backup</span><span><i class="pl-idle">1</i> idle</span><span><i class="pl-idle pl-silent"></i> no ping came</span><span>once you have decided:</span><span><i class="pl-ok"></i> write accepted</span><span><i class="pl-held"></i> write held up</span></p>${logs}<p class="pl-foot">Simulated: a small model of the protocol. One column is one second.</p>`;
}
