// Markup for the VMI figure. The reader sets two of the introspector's
// assumptions, the paging depth and the candidate KASLR shift, and the page
// replays the translation of linux_banner + shift over the recorded guest
// memory. Only the shift the original search found leads on to init_task and
// the task list, which is then rerun in full. The build renders the found
// shift with five-level paging, with the controls disabled; the client
// redraws the same parts from these functions.

import { esc } from "../../shared/format";
import { FIXTURE } from "./data";
import { hex, Memory, MiB2, probe, realLevels, run, triesOf, walk, WORKLOAD, type Fixture, type Probe, type Run, type Walk } from "./model";

export interface Props {
  preset?: unknown;
  caption?: unknown;
}

export interface State {
  la57: boolean;
  /** Try number of the candidate shift, 1 to triesOf(run). */
  attempt: number;
}

const code = (v: bigint | string) => `<code>${esc(typeof v === "string" ? v : hex(v))}</code>`;
const mib = (v: bigint) => `${Number(v / MiB2) * 2} MiB`;
const levels = (la57: boolean) => (la57 ? "five" : "four");

export function inputs(r: Run, st: State, disabled = false): string {
  const dis = disabled ? " disabled" : "";
  const want = r.linuxBanner & 0x1fffffn;
  const cands = r.candidates
    .map((c) => `<li class="${c.matches ? "vw-ok" : "vw-no"}">${code(c.pa)}${c.matches ? " <b>kernel image</b>" : ""}</li>`)
    .join("");
  const paging = [true, false]
    .map(
      (v) =>
        `<button type="button" name="la57-${v ? 1 : 0}" aria-pressed="${st.la57 === v}"${dis}>${v ? "5 levels (LA57 = 1, as read)" : "4 levels"}</button>`,
    )
    .join("");
  return `<p class="vw-prov">Recorded from a paused QEMU 8.2 TCG guest running Ubuntu kernel 6.8.0-155-generic: these inputs and the ${r.words} words of guest-physical memory the original tool read.</p>
<dl class="vw-inputs">
<div><dt>CR3</dt><dd>${code(r.cr3)} <span class="vw-src">vCPU register; bit 12 is already clear</span></dd></div>
<div class="vw-choose"><dt>Paging</dt><dd><span class="vw-seg" role="group" aria-label="Paging levels the introspector assumes">${paging}</span> <span class="vw-src">CR4.LA57 says five</span></dd></div>
<div><dt>Symbols</dt><dd>linux_banner ${code(r.linuxBanner)}, init_task ${code(r.initTaskLink)} <span class="vw-src">System.map, before KASLR</span></dd></div>
<div><dt>task_struct</dt><dd>tasks +${r.off.tasks}, pid +${r.off.pid}, comm +${r.off.comm} <span class="vw-src">BTF offsets</span></dd></div>
<div><dt>Banner copies</dt><dd><ul class="vw-cands">${cands}</ul> <span class="vw-src">only the kernel's keeps the low 21 bits ${code(want)}</span></dd></div>
</dl>`;
}

// ---- The search strip: every shift the original search tried -------------

const SW = 600;
const SH = 30;

export function stripSvg(probes: Probe[], attempt: number): string {
  const n = probes.length;
  const w = SW / n;
  const parts: string[] = [];
  // Merge equal neighbours into one rect each.
  let start = 0;
  for (let i = 1; i <= n; i++) {
    if (i === n || probes[i].outcome !== probes[start].outcome) {
      parts.push(`<rect class="vw-o-${probes[start].outcome}" x="${(start * w).toFixed(2)}" y="8" width="${((i - start) * w).toFixed(2)}" height="${SH - 10}"/>`);
      start = i;
    }
  }
  for (let i = 1; i < n; i++) parts.push(`<line class="vw-tick" x1="${(i * w).toFixed(2)}" x2="${(i * w).toFixed(2)}" y1="8" y2="${SH - 2}"/>`);
  const x = (attempt - 0.5) * w;
  parts.push(`<path class="vw-mark" d="M${(x - 5).toFixed(1)} 0 L${(x + 5).toFixed(1)} 0 L${x.toFixed(1)} 7 Z"/>`);
  parts.push(`<rect class="vw-sel" x="${((attempt - 1) * w).toFixed(2)}" y="7" width="${w.toFixed(2)}" height="${SH - 8}"/>`);
  return `<svg class="vw-strip" viewBox="0 0 ${SW} ${SH}" preserveAspectRatio="none" aria-hidden="true">${parts.join("")}</svg>`;
}

const OUTCOME_WORDS: Record<Probe["outcome"], string> = {
  absent: "an entry on the way is not present",
  other: "maps to another physical address",
  hit: "maps to the kernel's banner",
  unrecorded: "needs a word the original run never read",
};

export function legend(probes: Probe[]): string {
  const order: Probe["outcome"][] = ["absent", "other", "hit", "unrecorded"];
  return order
    .map((o) => [o, probes.filter((p) => p.outcome === o).length] as const)
    .filter(([, n]) => n > 0)
    .map(([o, n]) => `<span class="vw-key"><i class="vw-o-${o}"></i>${n} ${n === 1 ? "shift" : "shifts"}: ${OUTCOME_WORDS[o]}</span>`)
    .join("");
}

export function tryLabel(p: Probe): string {
  return `try ${p.attempt}: shift ${hex(p.shift)} (${mib(p.shift)})`;
}

// ---- One walk ---------------------------------------------------------------

function walkTable(w: Walk, real: Map<bigint, string>): string {
  const rows = w.levels
    .map((l) => {
      const really = real.get(l.table);
      const name = really && really !== l.name ? `${l.name} <span class="vw-really">really the ${really} table</span>` : l.name;
      let what: string;
      if (l.entry === null) what = `<span class="vw-bad">not recorded</span>`;
      else if (!l.present) what = `${code(l.entry)} <span class="vw-bad">P = 0</span>`;
      else if (l.large) what = `${code(l.entry)} <span>PS = 1: ${mib(w.pageSize!)} page</span>`;
      else what = `${code(l.entry)} <span>next table</span>`;
      return `<tr><th scope="row">${name}</th><td>${code(l.table)}</td><td>${l.index}</td><td>${what}</td></tr>`;
    })
    .join("");
  return `<div class="vw-tw"><table class="vw-walk"><thead><tr><th scope="col">Level</th><th scope="col">Table</th><th scope="col">Index</th><th scope="col">Entry</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

export function probeHtml(r: Run, mem: Memory, st: State, p: Probe): string {
  const w = p.walk;
  const real = realLevels(mem, r, w.va);
  let verdict: string;
  if (p.outcome === "hit") verdict = `<p class="vw-verdict vw-ok">It lands on the banner at ${code(w.pa!)}: the shift is ${code(p.shift)}.</p>`;
  else if (p.outcome === "other") {
    const d = Number((r.bannerPa - w.pa!) / MiB2) * 2;
    verdict = `<p class="vw-verdict">It lands on ${code(w.pa!)}, ${d} MiB ${d > 0 ? "below" : "above"} the banner, so this is not the shift.</p>`;
  } else if (p.outcome === "absent") verdict = `<p class="vw-verdict">The ${esc(w.levels[w.levels.length - 1].name)} entry is not present, so linux_banner + shift is not mapped and this is not the shift.</p>`;
  else {
    const last = w.levels[w.levels.length - 1];
    verdict = `<p class="vw-verdict vw-bad">The ${levels(st.la57)}-level walk next reads ${code(last.entryPa)}, an entry of the ${esc(real.get(last.table) ?? "unknown")} table taken as a ${esc(last.name)} entry. The original run never read that word, so the replay stops; the walk is one level out of step with the guest's tables.</p>`;
  }
  return `<p class="vw-step">Translate linux_banner + shift = ${code(w.va)} with ${levels(st.la57)}-level paging:</p>${walkTable(w, real)}${verdict}`;
}

// ---- The payoff: init_task and the process list ---------------------------

export function resultHtml(r: Run, mem: Memory, st: State, p: Probe): string {
  if (p.outcome !== "hit") {
    return `<p class="vw-none">init_task + shift is reached only through the shift that maps linux_banner to the banner. With ${p.outcome === "unrecorded" ? "this paging depth" : "this shift"} the task list is not read.</p>`;
  }
  const w = walk(mem, r.cr3, st.la57, r.initTask);
  const path = w.levels.map((l) => `${l.name} ${l.index}`).join(" → ");
  const tasks = r.hops
    .map((h) => `<li class="${WORKLOAD.has(h.comm) ? "vw-user" : ""}"><span>${h.pid}</span> ${esc(h.comm)}</li>`)
    .join("");
  return `<p class="vw-step">init_task = ${code(r.initTaskLink)} + ${code(p.shift)} = ${code(r.initTask)}: ${path} (${mib(w.pageSize!)} page) → ${code(w.pa!)}. Following tasks.next from there:</p>
<ol class="vw-ps" aria-label="Processes recovered from the guest, PID and name">${tasks}</ol>
<p class="vw-summary">${r.hops.length} tasks, then the last next pointer is ${code(r.closing)} = &amp;init_task.tasks and the list is closed. ${r.totalReads.toLocaleString("en-US")} reads of guest memory in all, ending with the test programs (highlighted).</p>`;
}

export interface View {
  r: Run;
  mem: Memory;
  probes: Probe[];
  p: Probe;
}

export function view(r: Run, mem: Memory, st: State): View {
  const n = triesOf(r);
  const probes = Array.from({ length: n }, (_, i) => probe(r, mem, st.la57, i + 1));
  return { r, mem, probes, p: probes[st.attempt - 1] };
}

export function caption(r: Run): string {
  return `Introspection of a real paused guest (QEMU 8.2 TCG, Ubuntu kernel 6.8.0-155-generic, 512 MiB, one vCPU), replayed over the ${r.words} words of guest memory the original tool read. A walk that needs any other word stops there.`;
}

/** A fresh view of the recorded memory, so probes do not add to run()'s count of reads. */
export const memory = (): Memory => new Memory(FIXTURE as unknown as Fixture);

export function render(props: Props = {}): string {
  const r = run();
  const mem = memory();
  const st: State = { la57: r.la57, attempt: triesOf(r) };
  const v = view(r, mem, st);
  const cap = typeof props.caption === "string" && props.caption.trim() ? props.caption : caption(r);
  return `<figure class="vw" data-attempt="${st.attempt}" aria-label="Virtual machine introspection of a paused Linux guest">
<div data-part="inputs">${inputs(r, st, true)}</div>
<div class="vw-search">
<div class="vw-searchhead"><span>Candidate shifts of linux_banner, 2 MiB apart, in the order the search tried them</span><output name="try-out" aria-live="polite">${esc(tryLabel(v.p))}</output></div>
<div class="vw-stripbox" data-part="strip">${stripSvg(v.probes, st.attempt)}</div>
<input type="range" name="try" min="1" max="${triesOf(r)}" step="1" value="${st.attempt}" aria-label="Candidate shift, by try number" aria-valuetext="${esc(tryLabel(v.p))}" disabled>
<div class="vw-legend" data-part="legend">${legend(v.probes)}</div>
</div>
<div class="vw-probe" data-part="probe">${probeHtml(r, mem, st, v.p)}</div>
<div class="vw-result" data-part="result">${resultHtml(r, mem, st, v.p)}</div>
<figcaption>${esc(cap)}</figcaption>
</figure>`;
}
