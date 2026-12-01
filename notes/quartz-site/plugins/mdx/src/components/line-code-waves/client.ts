// Browser side of the line-code figure: typing bits or pressing a preset
// re-encodes them and redraws the waveforms.

import { enableControls, lookup } from "../../shared/dom";
import { PRESETS, groupBits, parseBits } from "./model";
import { body } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lcw");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const field = input("bits");
  const presets = [...figure.querySelectorAll<HTMLButtonElement>(".lcw-presets button")];

  const draw = () => {
    const parsed = parseBits(field.value);
    if (!parsed) {
      field.setAttribute("aria-invalid", "true");
      part("body").querySelector(".lcw-note")!.textContent = "Type only 0s and 1s.";
      return;
    }
    field.removeAttribute("aria-invalid");
    part("body").innerHTML = body(parsed.bits, parsed.padded, parsed.truncated);
    const shown = groupBits(parsed.bits);
    for (const b of presets) b.setAttribute("aria-pressed", String(groupBits(parseBits(PRESETS[b.name])!.bits) === shown));
  };

  const onInput = () => draw();
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>(".lcw-presets button");
    if (!b) return;
    field.value = PRESETS[b.name];
    draw();
  };

  field.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  return () => {
    field.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
  };
}
