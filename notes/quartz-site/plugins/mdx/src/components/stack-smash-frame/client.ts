// Browser side of the stack-smashing frame figure. The reader types a payload
// (as text or hex), chooses what to write over the return address, and flips
// the mitigation switches; every change rebuilds the frame and the verdict.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { PRESETS, parse, type Mitigations, type Payload, type Target } from "./model";
import { svg, verdictBox } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.stack-smash-frame");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const text = input("payload");
  const targetSel = figure.querySelector<HTMLSelectElement>('select[name="target"]')!;

  const mit: Mitigations = { canary: true, nx: true, shadowStack: false, aslr: false };
  let mode: "text" | "hex" = "text";

  const payload = (): Payload => ({ fill: parse(text.value, mode), target: targetSel.value as Target });

  const draw = () => {
    const p = payload();
    part("plot").innerHTML = svg(p, mit);
    const box = part("verdict");
    const fresh = verdictBox(p, mit);
    const wrap = document.createElement("div");
    wrap.innerHTML = fresh;
    box.replaceWith(wrap.firstElementChild!);
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement;
    if (el.name === "mode") {
      const nextMode = el.value as "text" | "hex";
      if (nextMode !== mode) {
        // Keep the bytes the reader has, re-expressed in the new mode.
        const bytes = parse(text.value, mode);
        text.value = nextMode === "hex" ? bytes.map((b) => b.toString(16).padStart(2, "0")).join(" ") : bytes.map((b) => String.fromCharCode(b)).join("");
        mode = nextMode;
      }
    } else if (el.name in mit) {
      (mit as Record<string, boolean>)[el.name] = el.checked;
    }
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const button = (event.target as Element).closest("button");
    if (!button || button.name !== "preset") return;
    const preset = PRESETS.find((p) => p.id === button.value);
    if (!preset) return;
    mode = "text";
    figure.querySelector<HTMLInputElement>('input[name="mode"][value="text"]')!.checked = true;
    // Show the fill as hex when it is binary (shellcode), otherwise as text.
    const printable = preset.payload.fill.every((b) => b >= 0x20 && b < 0x7f);
    if (!printable) {
      mode = "hex";
      figure.querySelector<HTMLInputElement>('input[name="mode"][value="hex"]')!.checked = true;
      text.value = preset.payload.fill.map((b) => b.toString(16).padStart(2, "0")).join(" ");
    } else {
      text.value = preset.payload.fill.map((b) => String.fromCharCode(b)).join("");
    }
    targetSel.value = preset.payload.target;
    schedule();
  };

  figure.addEventListener("input", onInput);
  figure.addEventListener("change", onInput);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  // Restore control values after back/forward navigation.
  mode = (figure.querySelector<HTMLInputElement>('input[name="mode"]:checked')?.value as "text" | "hex") ?? "text";
  for (const k of ["canary", "nx", "shadowStack", "aslr"] as const) {
    mit[k] = figure.querySelector<HTMLInputElement>(`input[name="${k}"]`)?.checked ?? mit[k];
  }
  draw();

  return () => {
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("change", onInput);
    figure.removeEventListener("click", onClick);
    cancel();
  };
}
