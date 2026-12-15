// Browser side of the openat access-path figure: each control changes one
// part of the setup, and the model reruns the kernel's checks.

import { enableControls, instancePrefix, lookup } from "../../shared/dom";
import { openat, presetKey, PRESETS, type Setup } from "./model";
import { apply, GROUPS, result, stages, valueOf, type Key } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.acp");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="preset"]');
  if (!select) return () => {};
  // The stage list's id is static in the build; make it unique on this page.
  const listId = instancePrefix("acp-stages");
  part("stages").id = listId;
  for (const b of figure.querySelectorAll("button[aria-controls]")) b.setAttribute("aria-controls", listId);

  let s: Setup = { ...PRESETS.find((p) => p.key === presetKey(figure.dataset.preset))!.setup };
  const keys = new Set<string>(GROUPS.map((g) => g.key));

  const draw = () => {
    const o = openat(s);
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[value]")) {
      if (keys.has(b.name)) b.setAttribute("aria-pressed", String(valueOf(s, b.name as Key) === b.value));
    }
    part("result").innerHTML = result(s, o);
    part("stages").innerHTML = stages(o);
    const same = PRESETS.find((p) => GROUPS.every((g) => valueOf(p.setup, g.key) === valueOf(s, g.key)));
    select.value = same ? same.key : "custom";
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b) || !keys.has(b.name)) return;
    s = apply(s, b.name as Key, b.value);
    draw();
  };
  const onSelect = () => {
    const p = PRESETS.find((x) => x.key === select.value);
    if (!p) return;
    s = { ...p.setup };
    draw();
  };

  figure.addEventListener("click", onClick);
  select.addEventListener("change", onSelect);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    select.removeEventListener("change", onSelect);
  };
}
