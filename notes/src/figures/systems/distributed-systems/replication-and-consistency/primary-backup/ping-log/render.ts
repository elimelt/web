// Markup for the ping logs: a table a log, one column a second, with the outcome
// of one decision. The rows of writes and keys show what the view service can't see.

import { END, LOGS, NOW, missing, play, type Choice, type Log, type Run } from "./model.ts";

const NAMES = ["S1", "S2", "S3"];
export const BUTTONS: Record<Log, [Choice, string][]> = {
  a: [["promote", "Make S3 the primary"], ["wait", "Wait for S1"]],
  b: [["promote", "Make S3 the primary"], ["wait", "Wait for S1"]],
  c: [["promote", "Make S2 the primary"], ["wait", "Keep S1"]],
};

/** The decision each log starts with: the one that loses nothing. */
export const START: Record<Log, Choice> = { a: "promote", b: "wait", c: "promote" };

/** What came of a choice, from the run itself. */
export function outcome(log: Log, choice: Choice, r = play(log, choice)): string {
  const last = END - 1;
  const lost = missing(r, last);
  const first = r.acks.findIndex((ok, i) => ok && i >= NOW) + 1;
  if (log === "c") {
    if (choice === "wait") return `<b class="pl-bad">S1 answers “no such key” for ${lost} keys</b> that clients had saved. Its next ping is 1 again, so later pings show no fault.`;
    return "<b>Nothing is lost.</b> S2 has every key, and copies them to S3 before it accepts writes.";
  }
  if (choice === "wait") {
    const from = r.acks.lastIndexOf(true, NOW - 1) + 2;
    return `<b>Nothing is lost.</b> S1 was only cut off and returns in second 13. No write was accepted from second ${from} to second ${first - 1}.`;
  }
  if (lost) return `<b class="pl-bad">${lost} keys are lost.</b> The copy to S3 wasn’t finished, so S3 starts empty. S1 had all ${lost} until it came back, became the backup of S3 and was overwritten.`;
  return "<b>Nothing is lost,</b> and S3 accepts writes at once. S1 was only cut off, and comes back as the backup.";
}

const cells = (n: number, f: (i: number) => string): string => Array.from({ length: n }, (_, i) => f(i)).join("");

export function tableHtml(log: Log, choice: Choice): string {
  const r: Run = play(log, choice);
  const now = (i: number) => (i === NOW ? " pl-now" : "");
  const spans: string[] = [];
  for (let i = 0; i < END; ) {
    let j = i;
    while (j < END && r.views[j].num === r.views[i].num && (j === i || j !== NOW)) j++;
    const again = i === NOW && r.views[i].num === r.views[i - 1].num;
    spans.push(`<th scope="colgroup" colspan="${j - i}" class="pl-view${now(i)}">${again ? "" : `view ${r.views[i].num}`}</th>`);
    i = j;
  }
  const told = r.acknowledged[END - 1].length;
  const rows = NAMES.map((name, s) => {
    const pings = cells(END, (i) => {
      const v = r.views[i];
      const role = v.primary === s ? "primary" : v.backup === s ? "backup" : "idle";
      const p = r.pings[s][i];
      return `<td class="${now(i).trim()}"><i class="pl-${role}${p === null ? " pl-silent" : ""}">${p ?? `<span class="pl-sr">no ping</span>`}</i></td>`;
    });
    const has = r.acknowledged[END - 1].filter((k) => r.holds[END - 1][s].has(k)).length;
    const keys = r.pings[s][END - 1] === null ? "crashed" : `<b${has < told ? ' class="pl-bad"' : ""}>${has}</b><span class="pl-of"> of </span><span class="pl-slash">/</span>${told}`;
    return `<tr><th scope="row">${name}</th>${pings}<td class="pl-keys">${keys}</td></tr>`;
  }).join("");
  const writes = cells(END, (i) => `<td class="pl-w${now(i)}">${r.acks[i] ? '<i class="pl-ok" title="accepted"></i>' : '<i class="pl-held" title="blocked"></i>'}</td>`);
  return `<table><thead><tr><td></td>${spans.join("")}<td class="pl-keys">has keys</td></tr></thead><tbody>${rows}</tbody><tfoot><tr><th scope="row">writes</th>${writes}<td></td></tr></tfoot></table>`;
}

export function render(): string {
  const logs = LOGS.map((log) => {
    const buttons = BUTTONS[log].map(([c, words]) => `<button type="button" name="choice" value="${log}:${c}" aria-pressed="${c === START[log]}" disabled>${words}</button>`).join("");
    return `<section data-log="${log}" aria-label="Log ${log.toUpperCase()}"><h4>${log.toUpperCase()}</h4><div class="pl-body"><div data-part="table-${log}">${tableHtml(log, START[log])}</div><div class="pl-turn"><div class="pl-buttons" role="group" aria-label="Decision for log ${log.toUpperCase()}">${buttons}</div><p data-part="said-${log}" aria-live="polite">${outcome(log, START[log])}</p></div></div></section>`;
  }).join("");
  return `<p class="pl-key"><span><i class="pl-primary">1</i> primary</span><span><i class="pl-backup">1</i> backup</span><span><i class="pl-idle">1</i> idle</span><span><i class="pl-idle pl-silent"></i> no ping came</span><span><i class="pl-ok"></i> write accepted</span><span><i class="pl-held"></i> write blocked</span></p>${logs}<p class="pl-foot">Simulated: a small model of the protocol. One column is one second. The vertical line after second 10 is the moment of the decision.</p>`;
}
