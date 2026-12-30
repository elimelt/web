// Markup of the workbench: the code, six tests drawn as pods over time, and
// what each run of the chosen test saw and did.

import { esc } from "#lib/format.ts";
import { runAll, type Result, type Run, type Test, TESTS } from "./model.ts";
import { COUNT } from "./programs.ts";

const T = 200; // ms drawn
const TOP = 20; // pods drawn
const UNIT = 3.4; // height of a pod
const H = TOP * UNIT;
const LEFT = 15;
const HEAD = 9;

const x = (ms: number): number => LEFT + Math.min(ms, T);
const y = (pods: number): number => HEAD + H - Math.min(pods, TOP) * UNIT;

/** A step line through [ms, value] pairs, up to the right edge. */
function steps(line: [number, number][], value: (v: number) => number = (v) => v): string {
  const inside = line.filter(([t]) => t <= T);
  let d = "";
  for (const [i, [t, v]] of inside.entries()) d += i ? `H${x(t)}V${y(value(v))}` : `M${x(t)} ${y(value(v))}`;
  return `${d}H${x(T)}`;
}

const area = (line: [number, number][], from: number, value: (v: number) => number): string => `${steps(line, value)}V${y(from)}H${LEFT}Z`;

export function chart(r: Result): string {
  const extra = r.peak > r.most;
  const at = r.pods.find(([, n]) => n === r.peak)?.[0] ?? 0;
  const label = extra ? `<text class="cr-peak" x="${x(at) + (at > 150 ? -4 : 4)}" y="${y(r.peak) - 2.5}"${at > 150 ? ' text-anchor="end"' : ""}>${r.peak}${r.peak > TOP ? " ↑" : ""}</text>` : "";
  const off = r.down
    .filter(([from]) => from < T)
    .map(([from, to]) => `<rect class="cr-off" x="${x(from)}" y="${HEAD}" width="${x(to) - x(from)}" height="${H}"/>`)
    .join("");
  return `<svg viewBox="0 0 ${LEFT + T + 1} ${HEAD + H + 12}" aria-hidden="true">${off}
<path class="cr-pods" d="${area(r.pods, 0, (v) => Math.min(v, r.most))}"/>
${extra ? `<path class="cr-extra" d="${area(r.pods, r.most, (v) => Math.max(v, r.most))}"/>` : ""}
<path class="cr-asked" d="${steps(r.asked)}"/>
<path class="cr-base" d="M${LEFT} ${y(0)}H${x(T)}"/>
<text x="${LEFT - 4}" y="${y(r.asked[0][1]) + 3}" text-anchor="end">${r.asked[0][1]}</text>
<text x="${LEFT}" y="${y(0) + 10}">0</text><text x="${x(T)}" y="${y(0) + 10}" text-anchor="end">${T} ms</text>
${label}</svg>`;
}

export function verdict(r: Result): string {
  if (r.ok) return "passes";
  if (r.error) return "ends in an error";
  if (r.final !== r.want) return `ends with ${r.final}, not ${r.want}`;
  return `${r.peak} on the way to ${r.want}`;
}

const panel = (r: Result, title: string, chosen: boolean): string =>
  `<button type="button" class="cr-test${r.ok ? "" : " cr-bad"}" name="test" value="${r.id}" aria-pressed="${chosen}"><b>${esc(title)}</b>${chart(r)}<span class="cr-verdict">${r.ok ? "✓" : "✗"} ${verdict(r)}</span></button>`;

export const panels = (results: Result[], tests: Test[], chosen: string): string => results.map((r, i) => panel(r, tests[i].title, r.id === chosen)).join("");

const idle = (r: Run): boolean => !r.created && !r.taken && !r.deleted && !r.error;

const did = (r: Run): string => {
  const out: string[] = [];
  if (r.created) out.push(`creates ${r.created}`);
  if (r.taken) out.push(r.created ? `${r.taken} names taken` : `asks for ${r.taken}: name${r.taken > 1 ? "s" : ""} taken`);
  if (r.deleted) out.push(`deletes ${r.deleted}`);
  if (r.error) out.push(r.error === "crash" ? "crashes" : `fails: ${r.error}`);
  return out.join(", ") || "nothing";
};

const saw = (r: Run): string => (r.counted === null ? r.event : `${r.counted} of ${r.wanted}`);

const MOST_ROWS = 40;

export function log(r: Result, copies = 1): string {
  const rows: string[] = [];
  for (let i = 0; i < r.runs.length && rows.length < MOST_ROWS; ) {
    const run = r.runs[i];
    let same = 1;
    // A run that changes nothing is worth one line; five more of them are not.
    while (i > 0 && idle(run) && r.runs[i + same] && idle(r.runs[i + same])) same++;
    const who = copies > 1 ? `<td>${same > 1 ? "" : run.copy + 1}</td>` : "";
    const over = run.pods > r.most ? ' class="cr-over"' : "";
    rows.push(
      same > 1
        ? `<tr class="cr-idle"><td>${run.t}</td>${who}<td colspan="2">${same} more, nothing to do</td><td${over}>${run.pods}</td></tr>`
        : `<tr${idle(run) ? ' class="cr-idle"' : ""}><td>${run.t}</td>${who}<td>${esc(saw(run))}</td><td>${esc(did(run))}</td><td${over}>${run.pods}</td></tr>`,
    );
    i += same;
  }
  const events = r.runs.some((run) => run.counted === null);
  return `<table><thead><tr><th>ms</th>${copies > 1 ? "<th>copy</th>" : ""}<th>${events ? "notice" : "the cache shows"}</th><th>the run</th><th>pods</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

const WORDS = /(\/\/.*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(async|await|break|class|const|continue|do|else|false|for|function|if|in|let|new|null|of|return|throw|true|try|catch|typeof|undefined|var|while)\b/g;

/** The code with its keywords and comments marked, to lie under the text area. */
export function paint(source: string): string {
  let out = "";
  let at = 0;
  for (const m of source.matchAll(WORDS)) {
    out += esc(source.slice(at, m.index));
    out += m[3] ? `<b>${m[3]}</b>` : m[1] ? `<i>${esc(m[1])}</i>` : `<u>${esc(m[0])}</u>`;
    at = m.index + m[0].length;
  }
  return `${out}${esc(source.slice(at))}\n`;
}

export const score = (results: Result[]): string => {
  const ok = results.filter((r) => r.ok).length;
  return ok === results.length ? `All ${ok} tests pass` : `${ok} of ${results.length} tests pass`;
};

const CALLS: [string, string][] = [
  ["cache.get(key).replicas", "pods asked for"],
  ["cache.pods(key)", "names of the pods, oldest first"],
  ["cache.version", "newest write the cache shows"],
  ["api.create(key, name)", "without a name, the server picks one; if the name is taken, returns null"],
  ["api.delete(pod)", "does nothing if the pod is gone"],
  ["api.version", "this controller’s own last write"],
];

export function render(): string {
  const results = runAll(COUNT, 50);
  const source = COUNT.trimEnd();
  return `<div class="cr-code"><div class="cr-edit"><pre aria-hidden="true" data-part="paint">${paint(source)}</pre><textarea name="source" aria-label="The controller’s code, in JavaScript" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" readonly>${esc(source)}</textarea></div>
<p class="cr-said"><span data-part="said" role="status"></span> <span class="cr-back" data-part="back"></span></p>
<dl>${CALLS.map(([call, what]) => `<div><dt>${esc(call)}</dt><dd>${what}</dd></div>`).join("")}</dl></div>
<div class="cr-tests"><div class="cr-head"><strong data-part="score" role="status">${score(results)}</strong>
<fieldset class="cr-lag"><legend>Cache</legend><label><input type="radio" name="lag" value="50" checked disabled><span>50 ms behind</span></label><label><input type="radio" name="lag" value="0" disabled><span>up to date</span></label></fieldset></div>
<div class="cr-grid" data-part="tests">${panels(results, TESTS, "fresh")}</div>
<p class="cr-key"><span class="cr-k-pods">pods</span> <span class="cr-k-extra">more than asked for</span> <span class="cr-k-asked">asked for</span> <span class="cr-k-off">controller down</span> The cluster is simulated.</p></div>
<div class="cr-log"><p data-part="which">Every run in <b>${TESTS[0].title}</b></p><div class="cr-rows" data-part="log" tabindex="0" role="region" aria-label="Every run in the chosen test">${log(results[0])}</div></div>`;
}
