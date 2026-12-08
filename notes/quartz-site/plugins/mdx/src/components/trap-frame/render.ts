// Markup for the trap-frame figure. The build renders step 0 of the preset
// with the controls disabled; the client redraws the same parts from these
// functions on every step.

import { esc } from "../../shared/format";
import { PRESETS, presetKey, steps, WHO_LABEL, type Step, type Who } from "./model";

export interface Props {
  preset?: unknown;
}

/** Two lanes, user above kernel, with one numbered button per step in the lane of its mode. */
export function lanes(all: Step[], at: number): string {
  const chip = (s: Step, i: number) =>
    `<button type="button" class="tf-chip${i === at ? " tf-at" : ""}" data-step="${i}" style="grid-column:${i + 2};grid-row:${s.mode === "user" ? 1 : 2}" aria-label="Step ${i}: ${s.mode} mode, ${esc(s.where)}"${i === at ? ' aria-current="step"' : ""} disabled>${i}</button>`;
  return `<span class="tf-lane-name" style="grid-row:1">user</span><span class="tf-lane-name" style="grid-row:2">kernel</span>${all.map(chip).join("")}`;
}

export function where(s: Step): string {
  return `<code>${esc(s.where)}</code><span class="tf-file">${esc(s.file)}</span>`;
}

export function cpu(s: Step): string {
  return s.cpu.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
}

export function frame(s: Step): string {
  return s.regions
    .map(
      (r) => `<div class="tf-region"><div class="tf-h">${esc(r.title)}</div><ol class="tf-slots">${r.slots
        .map((sl) => {
          const cls = ["tf-slot", sl.who ? `tf-by-${sl.who}` : "tf-empty", sl.fresh ? "tf-fresh" : ""].filter(Boolean).join(" ");
          const title = sl.who ? ` title="written by the ${WHO_LABEL[sl.who]}"` : "";
          return `<li class="${cls}"${title}><span class="tf-name">${esc(sl.label)}</span><span class="tf-val">${sl.value === null ? "—" : esc(sl.value)}</span></li>`;
        })
        .join("")}</ol></div>`,
    )
    .join("");
}

export function position(i: number, n: number): string {
  return `Step ${i} of ${n - 1}`;
}

const CAPTION =
  "A replay of one entry into the Linux 6.18 kernel on x86-64 and the return to user mode. Register values were recorded on a KVM guest: with ptrace for the system call, and from the signal handler's ucontext for the page fault. The kernel-side steps follow the v6.18 source; kernel addresses, which user space cannot see, appear as symbol names.";

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const all = steps(key);
  const s = all[0];
  const who: Who[] = ["cpu", "entry", "kernel"];
  const legend = who
    .map((w) => `<span class="tf-key tf-by-${w}"><span class="tf-sw"></span><span>${WHO_LABEL[w]}</span></span>`)
    .join("");
  return `<figure class="tf" data-preset="${key}" aria-label="${esc(PRESETS[key].label)}: trap frame, step by step">
<div class="tf-top">
<span class="tf-title">${esc(PRESETS[key].label)}</span>
<span class="tf-nav"><button type="button" name="back" disabled>Back</button><output name="pos">${position(0, all.length)}</output><button type="button" name="next" disabled>Next</button></span>
</div>
<div class="tf-lanes" data-part="lanes" style="--tf-n:${all.length}">${lanes(all, 0)}</div>
<div class="tf-where" data-part="where">${where(s)}</div>
<div class="tf-body">
<section class="tf-regs"><div class="tf-h">Registers</div><dl data-part="cpu">${cpu(s)}</dl></section>
<section class="tf-frame" data-part="frame">${frame(s)}</section>
</div>
<p class="tf-text" data-part="text" aria-live="polite">${esc(s.text)}</p>
<div class="tf-legend">Saved by: ${legend}<span class="tf-key"><span class="tf-sw tf-sw-fresh"></span><span>written in this step</span></span></div>
<figcaption>${esc(CAPTION)}</figcaption>
</figure>`;
}
