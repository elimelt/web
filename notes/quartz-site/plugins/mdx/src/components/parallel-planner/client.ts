// Browser side of the parallelism planner: recomputes the model when a
// control changes, and loads a published configuration from its button.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { num } from "../../shared/format";
import { outputHtml, presetState, SELECTS, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.pp");
  if (!figure) return () => {};
  let s: State = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const out = parts.part("out");
  const eff = parts.input("efficiency");
  const effOut = parts.output("efficiency");
  const selects = Array.from(figure.querySelectorAll<HTMLSelectElement>("select[name]"));
  const buttons = Array.from(figure.querySelectorAll<HTMLButtonElement>("button[data-preset]"));
  const sched = frameScheduler(() => {
    out.innerHTML = outputHtml(s);
  });
  const sync = () => {
    for (const el of selects) el.value = String((s as unknown as Record<string, unknown>)[el.name]);
    eff.value = String(s.efficiency);
    effOut.textContent = num(s.efficiency, 2);
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.preset === s.preset));
  };
  const onSelect = (ev: Event) => {
    const el = ev.target as HTMLSelectElement;
    const def = SELECTS[el.name];
    const value = el.name === "overlap_ep" ? el.value === "true" : def.numeric ? Number(el.value) : el.value;
    s = { ...s, [el.name]: value, preset: "" };
    // A published stage split applies only to its own model and pipeline depth.
    if (el.name === "model" || el.name === "pp") s.stage_layers = null;
    sync();
    sched.schedule();
  };
  const onEff = () => {
    s = { ...s, efficiency: Number(eff.value) };
    effOut.textContent = num(s.efficiency, 2);
    sched.schedule();
  };
  const onPreset = (ev: Event) => {
    const key = (ev.currentTarget as HTMLButtonElement).dataset.preset ?? "";
    s = { ...presetState(key), efficiency: s.efficiency };
    sync();
    sched.schedule();
  };
  for (const el of selects) el.addEventListener("change", onSelect);
  for (const b of buttons) b.addEventListener("click", onPreset);
  eff.addEventListener("input", onEff);
  enableControls(figure);
  return () => {
    sched.cancel();
    for (const el of selects) el.removeEventListener("change", onSelect);
    for (const b of buttons) b.removeEventListener("click", onPreset);
    eff.removeEventListener("input", onEff);
  };
}
