// Browser side of the editable SchedulePod figure: every field of the incoming
// pod, and the NodeResourcesFit strategy, reschedules it; the node rows are
// recomputed and slide to their new rank. The static tables need no script.

import { enableControls, frameScheduler, lookup, prefersReducedMotion } from "../../shared/dom";
import { readoutHtml, rowsHtml, type Spec } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.spd-edit");
  if (!figure) return () => {};
  const form = figure.querySelector<HTMLFormElement>("form.spd-pod")!;
  const { part } = lookup(figure);
  const rows = part("rows"), readout = part("readout");
  const s: Spec = JSON.parse(figure.dataset.spec ?? "{}");
  const field = <T extends HTMLInputElement | HTMLSelectElement>(name: string) => form.querySelector<T>(`[name="${name}"]`)!;
  const weight = field<HTMLInputElement>("weight");

  const amount = (name: string, max: number): number | null => {
    const v = field<HTMLInputElement>(name).value.trim();
    if (v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 0), max) : null;
  };
  const read = () => {
    s.cpu = amount("cpu", 20000);
    s.mem = amount("mem", 80000);
    s.image = field<HTMLSelectElement>("image").value;
    s.zone = field<HTMLSelectElement>("zone").value as Spec["zone"];
    s.weight = amount("weight", 100) || 1;
    s.spot = field<HTMLInputElement>("spot").checked;
    s.gpu = field<HTMLInputElement>("gpu").checked;
    s.strategy = field<HTMLSelectElement>("strategy").value as Spec["strategy"];
  };

  const { schedule, cancel } = frameScheduler(() => {
    // Rows keep their identity by node name, so each can slide from its old rank.
    const before = new Map<string, number>();
    for (const r of rows.querySelectorAll<HTMLElement>("[data-node]")) before.set(r.dataset.node!, r.getBoundingClientRect().top);
    rows.innerHTML = rowsHtml(s);
    readout.innerHTML = readoutHtml(s);
    weight.disabled = s.zone === "";
    if (prefersReducedMotion()) return;
    for (const r of rows.querySelectorAll<HTMLElement>("[data-node]")) {
      const dy = (before.get(r.dataset.node!) ?? 0) - r.getBoundingClientRect().top;
      if (Math.abs(dy) > 1) r.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 260, easing: "ease-out" });
    }
  });

  const onInput = () => {
    read();
    schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();
  form.addEventListener("input", onInput);
  form.addEventListener("change", onInput);
  form.addEventListener("submit", onSubmit);
  enableControls(figure);
  weight.disabled = s.zone === "";
  return () => {
    cancel();
    form.removeEventListener("input", onInput);
    form.removeEventListener("change", onInput);
    form.removeEventListener("submit", onSubmit);
  };
}
