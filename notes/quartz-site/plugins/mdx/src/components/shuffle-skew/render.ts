// Markup for the shuffle skew figure. The build runs the job on the
// goodbooks-10k window and renders the finished figure with its controls
// disabled; the client reruns the job and redraws the same parts from these
// functions after every edit.

import { esc } from "../../shared/format";
import data from "../../../../../../content/ml/recommender-systems/intro-mapreduce-spark-shuffle-skew/sessions.json";
import { CAPS, EXAMPLE, imbalance, MAP_TASKS, parse, R_MAX, R_MIN, run, type Options, type Result } from "./model";

export const PRESETS: Record<string, string> = {
  goodbooks: (data as { sessions: string[] }).sessions.join("\n"),
  example: EXAMPLE,
};
const TITLES = (data as { titles: Record<string, string> }).titles;
export const DEFAULTS: Options = { cap: 0, combiner: false, reducers: 8 };

const int = (v: number): string => Math.round(v).toLocaleString("en-US");
const pct = (a: number, b: number): string => (b ? `${Math.round((100 * a) / b)}%` : "0%");

/** A pair key "a,b" as text, with book titles when the preset's title list has both. */
export function pairName(key: string): string {
  const [a, b] = key.split(",");
  const named = TITLES[a] && TITLES[b] ? ` (${TITLES[a]} and ${TITLES[b]})` : "";
  return `(${a}, ${b})${named}`;
}

export function maps(res: Result, combiner: boolean): string {
  const max = Math.max(1, ...res.maps.map((m) => m.emitted));
  return res.maps
    .map((m, t) => {
      const lines = m.first === m.last ? `line ${m.first}` : `lines ${m.first}–${m.last}`;
      const count = combiner ? `${int(m.emitted)} → ${int(m.shuffled)}` : int(m.emitted);
      return `<div class="ssk-task"><div class="ssk-task-label"><span>map ${t + 1} · ${lines}</span><span class="ssk-num">${count}</span></div><div class="ssk-track"><span class="ssk-emit" style="width:${((100 * m.emitted) / max).toFixed(2)}%"></span><span class="ssk-sent" style="width:${((100 * m.shuffled) / max).toFixed(2)}%"></span></div></div>`;
    })
    .join("");
}

export function longest(res: Result, cap: number): string {
  if (!res.sessions.length) return "No sessions.";
  const big = res.sessions.reduce((a, b) => (b.records > a.records ? b : a));
  const capNote = cap > 0 && big.n === cap ? ", at the cap," : "";
  return `Map output: <strong>${int(res.emitted)}</strong> records from ${int(res.sessions.length)} sessions. The largest session, line ${big.line}, has ${big.n} items${capNote} and emits ${big.n}·${big.n - 1}/2 = ${int(big.records)} of them (${pct(big.records, res.emitted)}).`;
}

export function lanes(res: Result, selected: number, live: boolean): string {
  const max = Math.max(1, ...res.reducers.map((r) => r.records));
  const few = res.reducers.length <= 16;
  return res.reducers
    .map((r, i) => {
      const h = (100 * r.records) / max;
      const hot = r.hottest ? (100 * r.hottest.records) / max : 0;
      const label = `Reducer ${i}: ${int(r.records)} records`;
      return `<button type="button" class="ssk-lane${i === selected ? " ssk-picked" : ""}" name="reducer" value="${i}" aria-pressed="${i === selected}" aria-label="${esc(label)}"${live ? "" : " disabled"}><span class="ssk-bar"><span class="ssk-load" style="height:${h.toFixed(2)}%">${few ? `<span class="ssk-top-num">${int(r.records)}</span>` : ""}</span><span class="ssk-hot" style="height:${hot.toFixed(2)}%"></span></span><span class="ssk-lab">${few || i % 4 === 0 ? `r${i}` : ""}</span></button>`;
    })
    .join("");
}

export function detail(res: Result, selected: number): string {
  const r = res.reducers[selected];
  if (!r) return "";
  const head = `<strong>Reducer ${selected}</strong>: ${int(r.records)} records, ${int(r.keys)} distinct pairs.`;
  const hot = r.hottest
    ? ` Its hottest pair, ${esc(pairName(r.hottest.key))}, arrives as ${int(r.hottest.records)} record${r.hottest.records === 1 ? "" : "s"} and reduces to a count of ${int(r.hottest.count)}.`
    : "";
  return head + hot;
}

export function overall(res: Result): string {
  const top = res.top[0];
  const hot = top ? ` The most frequent pair overall is ${esc(pairName(top.key))}, in ${int(top.count)} session${top.count === 1 ? "" : "s"}.` : "";
  return `Shuffled: <strong>${int(res.shuffled)}</strong> records. The busiest reducer carries <strong>${imbalance(res.reducers).toFixed(2)}×</strong> the mean load.${hot}`;
}

/** The reducer to show first: the busiest, lowest index on ties. */
export const busiest = (res: Result): number => res.reducers.reduce((best, r, i, all) => (r.records > all[best].records ? i : best), 0);

export function render(_props: Record<string, unknown> = {}): string {
  const text = PRESETS.goodbooks;
  const opts = DEFAULTS;
  const res = run(parse(text), opts);
  const sel = busiest(res);
  const caps = CAPS.map((c) => `<option value="${c}"${c === opts.cap ? " selected" : ""}>${c ? `${c} items` : "no cap"}</option>`).join("");
  return `<figure class="shuffle-skew">
<div class="ssk-top">
<div class="ssk-input">
<label class="ssk-text"><span class="ssk-head">Sessions, one per line</span><textarea name="sessions" rows="9" spellcheck="false" autocomplete="off" disabled>${esc(text)}</textarea></label>
<div class="ssk-row"><button type="button" name="preset" value="goodbooks" disabled>goodbooks-10k window</button><button type="button" name="preset" value="example" disabled>Three sessions</button></div>
<label class="ssk-row">Cap each session at <select name="cap" disabled>${caps}</select></label>
</div>
<div class="ssk-map">
<div class="ssk-row ssk-head"><span>Map, ${MAP_TASKS} tasks</span><label class="ssk-check"><input type="checkbox" name="combiner" disabled> combiner</label></div>
<div class="ssk-tasks" data-part="maps">${maps(res, opts.combiner)}</div>
<p class="ssk-note" data-part="longest">${longest(res, opts.cap)}</p>
</div>
</div>
<div class="ssk-reduce">
<div class="ssk-row ssk-head"><span>Shuffle by hash(pair) mod <i>R</i>, then reduce</span><span class="ssk-r"><i>R</i> = <button type="button" name="fewer" aria-label="Fewer reducers" disabled>−</button><output name="r">${opts.reducers}</output><button type="button" name="more" aria-label="More reducers" disabled>+</button></span></div>
<div class="ssk-lanes" data-part="lanes">${lanes(res, sel, false)}</div>
<p class="ssk-note" data-part="overall">${overall(res)}</p>
<p class="ssk-note" data-part="detail" aria-live="polite">${detail(res, sel)}</p>
</div>
<figcaption>Edit the sessions, separating items by spaces. The map function emits one record per pair of distinct items in a session, the shuffle sends each pair to reducer FNV-1a(pair) mod <i>R</i> (${R_MIN} to ${R_MAX}), and the combiner sums each map task's records per pair before the shuffle. Orange marks each reducer's hottest pair; pick a reducer to name it. The goodbooks-10k window is 400 consecutive sessions from its time-ordered ratings file, centred on the longest; a session is a run of consecutive ratings by one user, and single-book runs, which emit nothing, are left out.</figcaption>
</figure>`;
}
