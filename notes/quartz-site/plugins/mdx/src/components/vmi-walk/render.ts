// Markup for the VMI figure. render() runs the whole introspection over the
// recorded memory and draws the step the preset names, with the controls
// disabled; the client redraws the same parts from these functions.

import { esc } from "../../shared/format";
import { closedAt, hex, hopsAt, lastStep, PHASE_STEPS, presetKey, presetStep, run, WORKLOAD, type Hop, type Run } from "./model";

export interface Props {
  preset?: unknown;
  caption?: unknown;
}

/** Hops listed at once; earlier ones are counted on one line. */
export const SHOWN = 8;

const code = (v: bigint | string) => `<code>${esc(typeof v === "string" ? v : hex(v))}</code>`;
const mib = (v: bigint) => `${Number(v >> 20n)} MiB`;

function panel(n: number, title: string, open: boolean, pending: string, body: () => string): string {
  return `<section class="vw-phase${open ? "" : " vw-pending"}" data-phase="${n}">
<h4><span class="vw-n">${n}</span>${esc(title)}</h4>
${open ? body() : `<p class="vw-todo">${esc(pending)}</p>`}
</section>`;
}

export function inputs(r: Run): string {
  const rows: [string, string, string][] = [
    ["CR3", code(r.cr3), "vCPU register"],
    ["CR4.LA57", r.la57 ? "1: 5-level paging" : "0: 4-level paging", "vCPU register"],
    ["linux_banner", code(r.linuxBanner), "System.map, link time"],
    ["init_task", code(r.initTaskLink), "System.map, link time"],
    [
      "task_struct",
      `tasks +${r.off.tasks}, pid +${r.off.pid}, comm +${r.off.comm}`,
      "BTF offsets",
    ],
  ];
  const note = `<p class="vw-prov">Recorded from a paused QEMU 8.2 TCG guest running Ubuntu kernel 6.8.0-155-generic: these values and the ${r.words} qwords of guest-physical memory the tool read. Every step below is recomputed from them.</p>`;
  return `${note}<dl class="vw-inputs">${rows
    .map(([k, v, src]) => `<div><dt>${esc(k)}</dt><dd>${v} <span class="vw-src">${esc(src)}</span></dd></div>`)
    .join("")}</dl>`;
}

function phase1(r: Run): string {
  const want = r.linuxBanner & 0x1fffffn;
  const rows = r.candidates
    .map(
      (c) =>
        `<li class="${c.matches ? "vw-ok" : "vw-no"}">${code(c.pa)} <span>low 21 bits ${code(c.low21)}</span> <b>${c.matches ? "kernel image" : "a copy"}</b></li>`,
    )
    .join("");
  return `<p>The string <code>Linux version 6.8.0…</code> occurs ${r.candidates.length} times in the 512 MiB image. KASLR moves the kernel in 2 MiB steps, so only the real <code>linux_banner</code> keeps the low 21 bits of its link address, ${code(want)}.</p>
<ul class="vw-cands">${rows}</ul>`;
}

function phase2(r: Run): string {
  const lines = r.shiftRuns
    .map((s) => {
      const span = s.first === s.last ? `try ${s.first}` : `tries ${s.first} to ${s.last}`;
      if (s.kind === "absent") return `<li>${span}: the ${esc(s.level ?? "")} entry has P = 0</li>`;
      if (s.kind === "other") return `<li>${span}: mapped, but to another physical address</li>`;
      return `<li class="vw-ok">${span}: k = ${code(r.shift)} (${mib(r.shift)}) maps to ${code(r.bannerPa)}</li>`;
    })
    .join("");
  return `<p>Translate <code>linux_banner + k</code> for k = 0, 2 MiB, 4 MiB, … through the guest's page tables until it lands on ${code(r.bannerPa)}. ${r.tries} tries, ${r.shiftReads.toLocaleString("en-US")} memory reads:</p>
<ul class="vw-runs">${lines}</ul>`;
}

function phase3(r: Run): string {
  const t = r.init;
  const rows = ["PML5", "PML4", "PDPT", "PD", "PT"]
    .map((name) => {
      const l = t.levels.find((x) => x.name === name);
      if (!l) return `<tr class="vw-skip"><th>${name}</th><td colspan="3">not read: the PD entry already mapped the page</td></tr>`;
      const what = l.large ? `PS = 1: ${mib(t.pageSize!)} page` : l.present ? "next table" : "P = 0";
      return `<tr${l.large ? ' class="vw-leaf"' : ""}><th>${name}</th><td>${code(l.table)}</td><td>${l.index}</td><td>${code(l.entry)} <span>${what}</span></td></tr>`;
    })
    .join("");
  return `<p>init_task runs at ${code(r.initTaskLink)} + ${code(r.shift)} = ${code(r.initTask)}. CR3 ${code(r.cr3)} with the PCID bits and bit 12 cleared gives the first table.</p>
<div class="vw-tw"><table class="vw-walk"><thead><tr><th>level</th><th>table PA</th><th>index</th><th>entry</th></tr></thead><tbody>${rows}</tbody></table></div>
<p>init_task is at physical ${code(t.pa!)}.</p>`;
}

function hopRow(h: Hop, i: number): string {
  const user = WORKLOAD.has(h.comm) ? " vw-user" : "";
  const next = h.next === undefined ? `<span class="vw-dim">read directly</span>` : code(h.next);
  return `<li class="vw-hop${user}" data-i="${i}"><span class="vw-next">${next}</span><span class="vw-arrow">→</span><span class="vw-task">${code(h.task)}</span><span class="vw-arrow">→</span><span class="vw-pa">${code(h.taskPa)}</span><span class="vw-pid">${h.pid}</span><span class="vw-comm">${esc(h.comm)}</span></li>`;
}

function phase4(r: Run, step: number): string {
  const n = hopsAt(r, step);
  const from = Math.max(0, n - SHOWN);
  const earlier = from > 0 ? `<p class="vw-earlier">… ${from} earlier ${from === 1 ? "task" : "tasks"}</p>` : "";
  const rows = r.hops.slice(from, n).map((h, i) => hopRow(h, from + i)).join("");
  const close = closedAt(r, step)
    ? `<p class="vw-close">The last task's next = ${code(r.closing)} = &amp;init_task.tasks: back at the head, so the list is complete.</p>`
    : "";
  return `<p>Start at init_task.tasks = ${code(r.head)}. Each task is next − ${r.off.tasks}; read pid (+${r.off.pid}) and comm (+${r.off.comm}), then follow next.</p>
<div class="vw-hophead" aria-hidden="true"><span>next ptr</span><span></span><span>task VA</span><span></span><span>PA</span><span>pid</span><span>comm</span></div>
${earlier}<ol class="vw-hops">${rows}</ol>${close}`;
}

export function body(r: Run, step: number): string {
  return [
    panel(1, "Find the kernel image in physical memory", step >= 1, "Search the image for the banner string and keep the copy that KASLR could have produced.", () => phase1(r)),
    panel(2, "Find the virtual KASLR shift", step >= 2, "Try 2 MiB shifts of linux_banner's address until the guest's page tables map it to that copy.", () => phase2(r)),
    panel(3, "Translate init_task", step >= 3, "Walk the guest's page tables (five levels, since LA57 = 1) for init_task's run-time address.", () => phase3(r)),
    panel(4, "Walk the task list", step > PHASE_STEPS, "Follow init_task.tasks around the circular list, reading each task's pid and name.", () => phase4(r, step)),
  ].join("");
}

export function summary(r: Run, step: number): string {
  if (!closedAt(r, step)) {
    const n = hopsAt(r, step);
    if (n) return `${n} ${n === 1 ? "task" : "tasks"} read so far; the list has not come back to init_task yet.`;
    return step ? `Phase ${step} of 4 done.` : "Step through the introspection, or play it.";
  }
  const users = r.hops.filter((h) => WORKLOAD.has(h.comm)).map((h) => `${h.comm} ${h.pid}`).join(", ");
  return `${r.hops.length} tasks recovered with ${r.totalReads.toLocaleString("en-US")} reads of guest memory, ending with the test programs (${users}). The shift agrees with the guest's own /proc/kallsyms, and PIDs 1 to 49, which the guest's ps listed, are all here.`;
}

export const position = (r: Run, step: number): string => `Step ${step} of ${lastStep(r)}`;

export function caption(r: Run): string {
  return `Introspection of a real paused guest (QEMU 8.2 TCG, Ubuntu kernel 6.8.0-155-generic, 512 MiB, one vCPU) from outside it: only physical memory, two vCPU registers and the kernel's profile. The page reruns the algorithm over the ${r.words} qwords the original tool read; it never asks the guest anything.`;
}

export function render(props: Props = {}): string {
  const r = run();
  const preset = presetKey(props.preset);
  const step = presetStep(r, preset);
  const cap = typeof props.caption === "string" && props.caption.trim() ? props.caption : caption(r);
  const done = step >= lastStep(r);
  return `<figure class="vw" data-preset="${preset}" data-step="${step}" aria-label="Virtual machine introspection of a paused Linux guest">
<div class="vw-controls">
<button type="button" name="step" disabled>Step</button>
<button type="button" name="play" disabled>${done ? "Replay" : "Play"}</button>
<button type="button" name="reset" disabled>Reset</button>
<output name="pos" aria-live="polite">${esc(position(r, step))}</output>
</div>
<section class="vw-phase vw-given"><h4><span class="vw-n">0</span>What the introspector has</h4>${inputs(r)}</section>
<div data-part="body">${body(r, step)}</div>
<p class="vw-summary" data-part="summary" data-done="${done}">${esc(summary(r, step))}</p>
<figcaption>${esc(cap)}</figcaption>
</figure>`;
}
