// Markup for the TLB shootdown stepper. The build renders frame 0 of the
// preset with every control disabled; the client redraws the same parts from
// these functions after every step.

import { esc } from "../../shared/format";
import { PRESETS, REMOTE_LABEL, REMOTES, build, presetKey, type Cpu, type Frame, type Remote, type Status } from "./model";

export interface Props {
  preset?: unknown;
}

const STATUS_TEXT: Record<Status, string> = {
  initiator: "calls munmap(X)",
  running: "running P",
  lazy: "idle, P still loaded",
  other: "running Q",
  waiting: "waits for acks",
  ipi: "IPI on its way",
  acked: "invalidated X, acked",
  "skip-lazy": "skipped: lazy",
  "skip-other": "skipped: Q loaded",
  flushed: "flushed P's PCID",
  returned: "munmap returned",
};

const LOADED_TEXT: Record<Remote, string> = { P: "P", lazy: "P (lazy)", Q: "Q" };

export function cpu(f: Frame, i: number): string {
  const c: Cpu = f.cpus[i];
  const chips = c.tlb.length
    ? c.tlb
        .map((e) => {
          const stale = !f.ptePresent && e.mm === "P" && e.page === "X";
          const cls = `tlbsd-entry tlbsd-${e.mm}${stale ? " tlbsd-stale" : ""}`;
          return `<span class="${cls}" title="${stale ? "stale: X is no longer mapped" : e.mm === "Q" ? "valid, Q's PCID" : "valid"}">${e.mm}&#183;${e.page}${stale ? `<span class="tlbsd-tag">stale</span>` : ""}</span>`;
        })
        .join("")
    : `<span class="tlbsd-empty">empty</span>`;
  const gen = c.loaded === "Q" ? `P's PCID at gen ${c.gen}` : `gen ${c.gen}`;
  return `<span class="tlbsd-loaded">loaded: <b>${LOADED_TEXT[c.loaded]}</b> &#183; ${gen}</span>
<span class="tlbsd-tlb" aria-label="TLB entries">${chips}</span>
<span class="tlbsd-status" data-status="${c.status}">${STATUS_TEXT[c.status]}</span>`;
}

export function memory(f: Frame): string {
  const x = f.ptePresent ? "X &#8594; frame 37" : `X &#8594; <span class="tlbsd-gone">not present</span>`;
  const frame = f.frame === "mapped" ? "in use" : f.frame === "held" ? "not yet reusable" : "free";
  return `<span class="tlbsd-mitem"><span>P's page table</span><b>${x}</b></span>
<span class="tlbsd-mitem"><span>Frame 37</span><b>${frame}</b></span>
<span class="tlbsd-mitem"><span>P's generation</span><b>${f.tlbGen}</b></span>`;
}

export function counts(f: Frame, step: number, total: number): string {
  return `Step ${step} of ${total - 1} &#183; IPIs: <b>${f.ipis}</b> &#183; flushes deferred: <b>${f.deferred}</b>`;
}

export function select(i: number, value: Remote): string {
  const opts = REMOTES.map((r) => `<option value="${r}"${r === value ? " selected" : ""}>${REMOTE_LABEL[r]}</option>`).join("");
  return `<select name="cpu${i}" aria-label="CPU ${i} at the start" disabled>${opts}</select>`;
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const remotes = PRESETS[key];
  const frames = build(remotes);
  const f = frames[0];
  const cards = f.cpus
    .map(
      (_, i) => `<div class="tlbsd-card">
<div class="tlbsd-head"><span class="tlbsd-name">CPU ${i}</span>${i === 0 ? `<span class="tlbsd-fixed">Runs P</span>` : select(i, remotes[i - 1])}</div>
<div class="tlbsd-body" data-part="cpu${i}">${cpu(f, i)}</div>
</div>`,
    )
    .join("");
  return `<figure class="tlbsd" data-preset="${key}" aria-label="Simulation of a TLB shootdown on four CPUs">
<form class="tlbsd-form" autocomplete="off">
<div class="tlbsd-top"><span class="tlbsd-counts" data-part="counts">${counts(f, 0, frames.length)}</span><span class="tlbsd-buttons"><button type="button" name="step" disabled>Step</button><button type="button" name="reset" disabled>Reset</button></span></div>
<div class="tlbsd-mem" data-part="mem">${memory(f)}</div>
<div class="tlbsd-grid">${cards}</div>
</form>
<p class="tlbsd-event" data-part="event" aria-live="polite">${esc(f.text)}</p>
<figcaption>Simulation of Linux's shootdown on x86-64 with PCIDs; the rules follow <code>arch/x86/mm/tlb.c</code> in Linux 6.18. An entry P&#183;X is the translation of P's page X, tagged with P's PCID; a dashed border marks an entry of another process, Q. The menus set what CPUs 1 to 3 run when CPU 0 calls munmap; Step advances one action. Not shown: when munmap also frees page tables, lazy CPUs are interrupted too.</figcaption>
</figure>`;
}
