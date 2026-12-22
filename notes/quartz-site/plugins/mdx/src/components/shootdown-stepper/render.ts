// Markup for the TLB shootdown figure. Each CPU is a row: what it runs when
// CPU 0 calls munmap (a menu for CPUs 1 to 3), then its TLB before the call,
// what the shootdown does to it, its TLB when munmap returns, and what happens
// when it next runs P. Every cell comes from one run of build() for the chosen
// starting states, so the whole sequence is on screen at once; the numbered
// steps below the table replay the same run in order. The build renders the
// preset with the menus disabled; the client redraws from these functions
// when a menu changes.

import { esc } from "../../shared/format";
import { PRESETS, REMOTE_LABEL, REMOTES, build, presetKey, type Cpu, type Frame, type Remote } from "./model";

export interface Props {
  preset?: unknown;
}

/** Indexes into build()'s frames: before the call, after the remote flushes, when munmap returns. */
export const BEFORE = 0;
export const TARGETS = 3;
export const ACKED = 4;
export const RETURNED = 5;

const LOADED_TEXT: Record<Remote, string> = { P: "P", lazy: "P (lazy)", Q: "Q" };

export function tlb(f: Frame, c: Cpu): string {
  const chips = c.tlb.length
    ? c.tlb
        .map((e) => {
          const stale = !f.ptePresent && e.mm === "P" && e.page === "X";
          const cls = `tlbsd-entry tlbsd-${e.mm}${stale ? " tlbsd-stale" : ""}`;
          return `<span class="${cls}" title="${stale ? "stale: X is no longer mapped" : e.mm === "Q" ? "valid, Q's PCID" : "valid"}">${e.mm}&#183;${e.page}${stale ? `<span class="tlbsd-tag">stale</span>` : ""}</span>`;
        })
        .join("")
    : `<span class="tlbsd-empty">no P or Q entries</span>`;
  const gen = c.loaded === "Q" ? `P's PCID at gen ${c.gen}` : `gen ${c.gen}`;
  return `<span class="tlbsd-tlb">${chips}</span><span class="tlbsd-gen">loaded ${LOADED_TEXT[c.loaded]} &#183; ${gen}</span>`;
}

/** What the shootdown itself does to CPU i, read from the frames that choose the targets and collect the acknowledgements. */
export function during(frames: Frame[], i: number): { text: string; tone: string } {
  const f = frames[ACKED];
  if (i === 0) {
    const n = f.ipis;
    return {
      text: `clears the PTE, raises P's generation to ${f.tlbGen}, runs invlpg X; ${n ? `sends ${n} IPI${n === 1 ? "" : "s"} and waits for ${n === 1 ? "the ack" : `${n} acks`}` : "sends no IPI"}`,
      tone: n ? "ipi" : "",
    };
  }
  const s = frames[TARGETS].cpus[i].status;
  if (s === "ipi") return { text: "IPI: runs invlpg X and acks", tone: "ipi" };
  if (s === "skip-lazy") return { text: "no IPI: idle in lazy TLB mode", tone: "skip" };
  return { text: "no IPI: Q is loaded", tone: "skip" };
}

/** What happens when CPU i next runs P, from the last frame. */
export function later(frames: Frame[], i: number): { text: string; tone: string } {
  const last = frames[frames.length - 1].cpus[i];
  if (last.status === "flushed") {
    const c = frames[RETURNED].cpus[i];
    return { text: `its gen ${c.gen} is behind ${frames[RETURNED].tlbGen}: flushes P's whole PCID`, tone: "flush" };
  }
  return { text: "nothing further: already current", tone: "" };
}

/** The four data cells of each CPU's row, one string per CPU. */
export function cells(frames: Frame[]): string[] {
  const last = frames[frames.length - 1];
  return frames[BEFORE].cpus.map((_, i) => {
    const d = during(frames, i);
    const l = later(frames, i);
    return `<td data-label="Before munmap">${tlb(frames[BEFORE], frames[BEFORE].cpus[i])}</td>
<td data-label="During the shootdown"><span class="tlbsd-act" data-tone="${d.tone}">${esc(d.text)}</span></td>
<td data-label="When munmap returns">${tlb(frames[RETURNED], frames[RETURNED].cpus[i])}</td>
<td data-label="When it next runs P"><span class="tlbsd-act" data-tone="${l.tone}">${esc(l.text)}</span>${l.tone ? tlb(last, last.cpus[i]) : ""}</td>`;
  });
}

export function summary(frames: Frame[]): string {
  const f = frames[RETURNED];
  const n = f.ipis;
  const wait = n ? `after ${n === 1 ? "one ack" : `${n} acks`}` : "with no wait";
  return `IPIs: <b>${n}</b> &#183; flushes deferred to the next switch to P: <b>${f.deferred}</b> &#183; frame 37 is freed when munmap returns, ${wait}`;
}

export function steps(frames: Frame[]): string {
  return frames.map((f) => `<li>${esc(f.text)}</li>`).join("");
}

export function select(i: number, value: Remote): string {
  const opts = REMOTES.map((r) => `<option value="${r}"${r === value ? " selected" : ""}>${REMOTE_LABEL[r]}</option>`).join("");
  return `<select name="cpu${i}" aria-label="What CPU ${i} runs when CPU 0 calls munmap" disabled>${opts}</select>`;
}

export function body(frames: Frame[], remotes: Remote[]): string {
  return cells(frames)
    .map((c, i) => {
      const what = i === 0 ? `<span class="tlbsd-fixed">Runs P, calls munmap(X)</span>` : select(i, remotes[i - 1]);
      return `<tr data-cpu="${i}"><th scope="row"><span class="tlbsd-name">CPU ${i}</span>${what}</th>${c}</tr>`;
    })
    .join("");
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const remotes = PRESETS[key];
  const frames = build(remotes);
  return `<figure class="tlbsd" data-preset="${key}" aria-label="TLB shootdown on four CPUs, by what each CPU runs">
<form class="tlbsd-form" autocomplete="off">
<table class="tlbsd-table">
<thead><tr><th scope="col">CPU, and what it runs</th><th scope="col">Before munmap</th><th scope="col">During the shootdown</th><th scope="col">When munmap returns</th><th scope="col">When it next runs P</th></tr></thead>
<tbody data-part="rows">${body(frames, remotes)}</tbody>
</table>
</form>
<p class="tlbsd-summary" data-part="summary" aria-live="polite">${summary(frames)}</p>
<details class="tlbsd-steps"><summary>Every step in order</summary><ol data-part="steps">${steps(frames)}</ol></details>
<figcaption>Simulation of Linux's shootdown on x86-64 with PCIDs; the rules follow <code>arch/x86/mm/tlb.c</code> in Linux 6.18. CPU 0 unmaps P's page X, held in frame 37. An entry P&#183;X is the translation of P's page X, tagged with P's PCID; a dashed border marks an entry of another process, Q. The menus set what CPUs 1 to 3 run when CPU 0 calls munmap. Not shown: when munmap also frees page tables, lazy CPUs are interrupted too.</figcaption>
</figure>`;
}
