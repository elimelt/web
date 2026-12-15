// Markup for the openat sensor figure. Part 1 is a simulated timeline of one
// openat() call (thread A) and a writer (thread B) that changes byte 8 of the
// path: a slider places the write, and a table shows what the tracepoint
// sensor logged, what the kernel opened and what an LSM file_open hook sees.
// Part 2 is the measured outcome counts from race.c on Linux 6.18. The build
// renders the preset with the controls disabled; client.ts redraws the parts.

import { esc, num } from "../../shared/format";
import { VERIFIER } from "./data";
import { bars, CONDITIONS, END, facts, other, PATH, RUNS, simulate, timeline, type Ch, type Condition, type Outcome, type Scenario, type Verdict } from "./model";

export interface Props {
  /** both | timeline | measured: which parts to show. */
  show?: unknown;
  /** race | fault: the timeline's starting scenario. */
  scenario?: unknown;
  /** When B writes, 0 to 100 on the simulated time axis. */
  write?: unknown;
  /** ab | ba: B changes byte 8 from a to b, or from b to a. */
  direction?: unknown;
  /** median | 1 to 5: which measured run the bars show. */
  run?: unknown;
  caption?: unknown;
}

export interface State {
  show: "both" | "timeline" | "measured";
  scenario: Scenario;
  write: number;
  from: Ch;
  run: number | "median";
}

export function stateFrom(p: Props): State {
  const show = p.show === "timeline" || p.show === "measured" ? p.show : "both";
  const scenario: Scenario = p.scenario === "fault" ? "fault" : "race";
  const w = Math.round(Number(p.write));
  const write = p.write !== undefined && p.write !== null && p.write !== "" && Number.isFinite(w) ? Math.max(0, Math.min(END, w)) : 26;
  const from: Ch = p.direction === "ba" ? "b" : "a";
  const rn = Number(p.run);
  const run = RUNS.includes(rn) ? rn : "median";
  return { show, scenario, write, from, run };
}

const pct = (a: number, b: number, d = 1): string => `${num((100 * a) / b, d)}%`;
const int = (n: number): string => Math.round(n).toLocaleString("en-US");

// part 1: the simulated timeline -------------------------------------------------

const W = 640, L = 84, R = 14;
const AY = 46, BY = 122, LH = 22;
const H = 178;
const x = (t: number) => L + ((W - L - R) * t) / END;

const SHORT: Record<string, string> = {
  entry: "entry",
  tracepoint: "tracepoint (copy 1)",
  fault: "page fault",
  getname: "getname() (copy 2)",
  lookup: "lookup",
  lsm: "file_open",
  return: "return",
};

export function timelineSvg(s: State): string {
  const tl = timeline(s.scenario);
  const o = simulate({ scenario: s.scenario, write: s.write, from: s.from });
  const g: string[] = [];
  g.push(`<text class="snr-lane" x="${L - 8}" y="${AY + LH / 2 + 4}">thread A</text><text class="snr-lanesub" x="${L - 8}" y="${AY + LH / 2 + 17}">openat()</text>`);
  g.push(`<text class="snr-lane" x="${L - 8}" y="${BY + LH / 2 + 1}">byte 8</text><text class="snr-lanesub" x="${L - 8}" y="${BY + LH / 2 + 14}">${s.scenario === "fault" ? "no writer" : "thread B"}</text>`);
  g.push(`<line class="snr-guide" x1="${x(0)}" x2="${x(END)}" y1="${AY + LH / 2}" y2="${AY + LH / 2}"/>`);
  for (const st of tl.steps) {
    g.push(`<rect class="snr-step snr-${st.key}" x="${x(st.from).toFixed(1)}" y="${AY}" width="${(x(st.to) - x(st.from)).toFixed(1)}" height="${LH}" rx="2"><title>${esc(st.label)}</title></rect>`);
    g.push(`<text class="snr-steplabel" x="${x((st.from + st.to) / 2).toFixed(1)}" y="${AY - 7}">${esc(SHORT[st.key])}</text>`);
  }
  // what each copy read
  const c1 = o.copy1.ok ? `read “${o.copy1.ch}”` : "−EFAULT";
  g.push(`<circle class="snr-copy${o.copy1.ok ? "" : " snr-fail"}" cx="${x(tl.copy1).toFixed(1)}" cy="${AY + LH / 2}" r="4.5"/><text class="snr-read${o.copy1.ok ? "" : " snr-readfail"}" x="${x(tl.copy1).toFixed(1)}" y="${AY + LH + 15}">${c1}</text>`);
  g.push(`<circle class="snr-copy" cx="${x(tl.copy2).toFixed(1)}" cy="${AY + LH / 2}" r="4.5"/><text class="snr-read" x="${x(tl.copy2).toFixed(1)}" y="${AY + LH + 15}">read “${o.copy2}”</text>`);
  // byte 8 in user memory over time
  const band = (a: number, b: number, cls: string, text: string) =>
    b > a ? `<rect class="snr-band ${cls}" x="${x(a).toFixed(1)}" y="${BY}" width="${(x(b) - x(a)).toFixed(1)}" height="${LH}"/>${x(b) - x(a) > 30 ? `<text class="snr-bandlabel" x="${x((a + b) / 2).toFixed(1)}" y="${BY + LH / 2 + 4}">${esc(text)}</text>` : ""}` : "";
  if (s.scenario === "fault") {
    const back = tl.steps.find((st) => st.key === "fault")!.to;
    g.push(band(0, back, "snr-absent", "page not present"));
    g.push(band(back, END, `snr-${s.from}`, `“${s.from}”`));
  } else {
    g.push(band(0, s.write, `snr-${s.from}`, `“${s.from}”`));
    g.push(band(s.write, END, `snr-${other(s.from)}`, `“${other(s.from)}”`));
    const wx = x(s.write).toFixed(1);
    g.push(`<line class="snr-write" x1="${wx}" x2="${wx}" y1="${AY - 2}" y2="${BY + LH + 4}"/>`);
    g.push(`<path class="snr-writemark" d="M${wx} ${BY + LH + 2} l-5 8 h10 z"/>`);
    const anchor = s.write > 80 ? "end" : s.write < 12 ? "start" : "middle";
    g.push(`<text class="snr-writelabel" x="${wx}" y="${BY + LH + 22}" text-anchor="${anchor}">B writes “${other(s.from)}” at t = ${s.write}</text>`);
  }
  g.push(`<text class="snr-axis" x="${x(END)}" y="12" text-anchor="end">simulated time, illustrative units</text>`);
  return `<svg class="snr-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Simulated timeline of one openat call and a write to its path">${g.join("")}</svg>`;
}

const VERDICT: Record<Verdict, string> = {
  match: "The log matches the opened file.",
  "saw-a-opened-b": "Mismatch: the log names /tmp/tt/a, the kernel opened /tmp/tt/b.",
  "saw-b-opened-a": "Mismatch: the log names /tmp/tt/b, the kernel opened /tmp/tt/a.",
  "read-failed": "The sensor logged no path; the kernel opened the file anyway.",
};

function phaseText(s: State, o: Outcome): string {
  if (s.scenario === "fault") return "The page holding the path was dropped with MADV_DONTNEED just before the call. The tracepoint program may not sleep, so its read cannot fault the page in and fails. getname() can sleep: it takes the fault, the page is read back in, and the copy succeeds.";
  switch (o.phase) {
    case "before-copy-1":
      return "B writes before copy 1, so both copies read the new byte.";
    case "between":
      return "B writes between the copies: the sensor read the old byte, getname() the new one, and the lookup only uses getname()'s copy.";
    default:
      return "B writes after copy 2. The kernel already has its own copy, so the write changes nothing for this call.";
  }
}

export function outcomeHtml(s: State): string {
  const tl = timeline(s.scenario);
  const o = simulate({ scenario: s.scenario, write: s.write, from: s.from });
  const logged = o.copy1.ok ? `<code>${PATH(o.copy1.ch)}</code>` : `nothing: read failed, ${num(o.copy1.err, 0)} (EFAULT)`;
  const row = (who: string, what: string, how: string, cls = "") => `<tr${cls ? ` class="${cls}"` : ""}><td>${who}</td><td>${what}</td><td class="snr-how">${how}</td></tr>`;
  const bad = o.verdict !== "match";
  return `<table class="snr-table"><thead><tr><th>Observer</th><th>Path</th><th>Source</th></tr></thead><tbody>
${row("Tracepoint sensor logged", logged, `copy 1 from user memory at t = ${tl.copy1}`, bad ? "snr-wrong" : "")}
${row("Kernel opened", `<code>${PATH(o.opened)}</code>`, `copy 2 by getname() at t = ${tl.copy2}`)}
${row("LSM file_open hook sees", `<code>${PATH(o.lsm)}</code>`, "the opened file itself")}
</tbody></table>
<p class="snr-verdict" data-tone="${bad ? "bad" : "ok"}">${esc(VERDICT[o.verdict])}</p>
<p class="snr-note">${esc(phaseText(s, o))}</p>`;
}

function timelineHtml(s: State): string {
  const btn = (name: string, label: string, on: boolean) => `<button type="button" name="${name}" class="snr-btn" aria-pressed="${on}" disabled>${esc(label)}</button>`;
  return `<div class="snr-part" data-part="timeline-part">
<div class="snr-head">Simulation: one openat() call and a writer</div>
<div class="snr-controls">
<div class="snr-group" role="group" aria-label="Scenario">${btn("sc-race", "Racing writer", s.scenario === "race")}${btn("sc-fault", "Page not present", s.scenario === "fault")}</div>
<div class="snr-group" role="group" aria-label="Write direction">${btn("dir-a", "B writes a → b", s.from === "a")}${btn("dir-b", "B writes b → a", s.from === "b")}</div>
<label class="snr-slider"><span>B's write at <output name="write">${s.scenario === "fault" ? "no writer" : `t = ${s.write}`}</output></span><input type="range" name="write" min="0" max="${END}" step="1" value="${s.write}" disabled></label>
</div>
<div class="snr-scroll" data-part="timeline">${timelineSvg(s)}</div>
<div data-part="outcome">${outcomeHtml(s)}</div>
</div>`;
}

// part 2: measured ---------------------------------------------------------------

const CAT_LABEL: Record<Verdict, string> = {
  match: "match",
  "saw-a-opened-b": "saw a, opened b",
  "saw-b-opened-a": "saw b, opened a",
  "read-failed": "sensor read failed",
};
const COND_LABEL: Record<Condition, string> = {
  clean: "clean: no writer",
  race: "race: B flips byte 8",
  fault: "fault: path page dropped before each call",
};

export function measuredBars(s: State): string {
  return CONDITIONS.map((c) => {
    const rows = bars(c, s.run).map((b) => {
      const w = (100 * b.value) / b.iter;
      const whisker = s.run === "median" && b.max > b.min ? `<span class="snr-range" style="left:${((100 * b.min) / b.iter).toFixed(2)}%;width:${((100 * (b.max - b.min)) / b.iter).toFixed(2)}%"></span>` : "";
      const title = `${COND_LABEL[c]}, ${CAT_LABEL[b.cat]}: ${int(b.value)} of ${int(b.iter)} calls${s.run === "median" ? ` (median; runs ${int(b.min)} to ${int(b.max)})` : ` (run ${s.run})`}`;
      return `<div class="snr-barrow" data-cat="${b.cat}" title="${esc(title)}"><span class="snr-cat">${esc(CAT_LABEL[b.cat])}</span><span class="snr-track"><span class="snr-fill snr-f-${b.cat}" style="width:${w.toFixed(2)}%"></span>${whisker}</span><span class="snr-val">${pct(b.value, b.iter)} <span class="snr-count">(${int(b.value)})</span></span></div>`;
    });
    return `<div class="snr-cond"><div class="snr-condlabel">${esc(COND_LABEL[c])}</div>${rows.join("")}</div>`;
  }).join("");
}

function measuredFacts(): string {
  const f = facts();
  return `<ul class="snr-facts">
<li>Race: the sensor named the wrong file in ${pct(f.raceMismatchMin, 1)} to ${pct(f.raceMismatchMax, 1)} of calls, split evenly by direction (${pct(f.raceAShareMin, 1)} to ${pct(f.raceAShareMax, 1)} of mismatches were “saw a, opened b”). Clean: ${f.cleanMismatch} mismatches.</li>
<li>Fault: bpf_probe_read_user_str returned −EFAULT on ${int(f.faultEfault)} of ${int(f.faultCalls)} calls, while every openat succeeded (${f.openFail} failures in ${int(f.calls)} calls).</li>
<li>A sleepable tracepoint program, which could fault the page in, did not load on 6.18. Verifier: “${esc(VERIFIER)}”.</li>
</ul>`;
}

function measuredHtml(s: State): string {
  const btn = (run: number | "median", label: string) => `<button type="button" name="run-${run}" class="snr-btn" aria-pressed="${s.run === run}" disabled>${label}</button>`;
  return `<div class="snr-part" data-part="measured-part">
<div class="snr-head">Measured: 100,000 openat calls per run, Linux 6.18</div>
<div class="snr-controls"><div class="snr-group" role="group" aria-label="Run">${btn("median", "Median of 5")}${RUNS.map((r) => btn(r, `Run ${r}`)).join("")}</div></div>
<div class="snr-legend"><span>Bar: share of calls</span><span class="snr-legend-range" data-part="rangekey"${s.run === "median" ? "" : " hidden"}><i class="snr-key-range"></i>range over the 5 runs</span></div>
<div class="snr-bars" data-part="bars">${measuredBars(s)}</div>
${measuredFacts()}
</div>`;
}

// the figure ---------------------------------------------------------------------

export function render(props: Props): string {
  const s = stateFrom(props);
  const dflt =
    s.show === "measured"
      ? "Counts from race.c with a BPF program on the sys_enter_openat tracepoint, Linux 6.18 on a 2.1 GHz Intel Xeon (Firecracker VM, 4 vCPUs), 5 runs per condition. A call counts as a mismatch when byte 8 of the logged path differs from the file the descriptor refers to."
      : s.show === "timeline"
        ? "The timeline is a simulation with illustrative times; only the order of the steps follows the kernel (tracepoint, getname(), lookup, security_file_open())."
        : "Top: a simulation with illustrative times; only the order of the steps follows the kernel. Bottom: counts measured with race.c and a sys_enter_openat BPF program on Linux 6.18 (2.1 GHz Intel Xeon, Firecracker VM), 5 runs per condition.";
  const caption = typeof props.caption === "string" ? props.caption : dflt;
  return `<figure class="snr" data-state="${esc(JSON.stringify(s))}">
${s.show !== "measured" ? timelineHtml(s) : ""}
${s.show !== "timeline" ? measuredHtml(s) : ""}
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
