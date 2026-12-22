// Browser side of the Meselson-Stahl band figure: the reader edits the
// protocol (media, generations, steps, heat), and the tubes and the verdict
// are recomputed from the model.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { DEFAULT, MAX_GENERATIONS, MAX_STEPS, predict, type Medium } from "./model";
import { cloneProtocol, editor, tubes, verdict } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.meselson-stahl-bands");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const form = figure.querySelector("form")!;
  const steps = part("steps");
  const add = button("add");
  const heat = figure.querySelector<HTMLInputElement>('input[name="heat"]')!;
  const protocol = cloneProtocol(DEFAULT);

  /** Reads the protocol back from the controls, which back/forward navigation may have restored. */
  const read = () => {
    protocol.steps = [...steps.querySelectorAll<HTMLElement>(".meselson-stahl-bands-step")].map((li) => {
      const g = Number(li.querySelector<HTMLInputElement>('input[name="gens"]')!.value);
      return {
        medium: li.querySelector<HTMLSelectElement>('select[name="medium"]')!.value as Medium,
        generations: Math.min(MAX_GENERATIONS, Math.max(1, Number.isFinite(g) ? Math.round(g) : 1)),
      };
    });
    protocol.heat = heat.checked;
  };

  const sync = () => {
    const rows = steps.querySelectorAll<HTMLElement>(".meselson-stahl-bands-step");
    rows.forEach((li, i) => {
      const g = protocol.steps[i].generations;
      li.querySelector<HTMLButtonElement>('button[name="less"]')!.disabled = g <= 1;
      li.querySelector<HTMLButtonElement>('button[name="more"]')!.disabled = g >= MAX_GENERATIONS;
      li.querySelector<HTMLButtonElement>('button[name="remove"]')!.disabled = protocol.steps.length <= 1;
      li.querySelector<HTMLElement>(".meselson-stahl-bands-plural")!.textContent = g === 1 ? "generation" : "generations";
    });
    add.disabled = protocol.steps.length >= MAX_STEPS;
  };

  const draw = () => {
    const preds = predict(protocol);
    part("tubes").innerHTML = tubes(protocol, preds);
    part("verdict").innerHTML = verdict(protocol, preds);
  };
  const { schedule, cancel } = frameScheduler(draw);

  /** Rebuilds the step list, keeping focus on the same control of the same step where it still exists. */
  const rebuild = (focus?: { step: number; name: string }) => {
    steps.innerHTML = editor(protocol);
    enableControls(steps);
    sync();
    if (focus) {
      const li = steps.querySelector(`[data-step="${Math.min(focus.step, protocol.steps.length - 1)}"]`);
      const el = li?.querySelector<HTMLElement>(`[name="${focus.name}"]`);
      (el && !(el as HTMLButtonElement).disabled ? el : li?.querySelector<HTMLElement>('select[name="medium"]'))?.focus();
    }
  };

  const onInput = (event: Event) => {
    const t = event.target as HTMLInputElement;
    read();
    if (t.name === "gens" && event.type === "change") t.value = String(protocol.steps[Number(t.closest("li")!.dataset.step)].generations);
    sync();
    schedule();
  };
  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b || b.disabled) return;
    read();
    const li = b.closest<HTMLElement>(".meselson-stahl-bands-step");
    const i = li ? Number(li.dataset.step) : -1;
    if (b.name === "less") protocol.steps[i].generations = Math.max(1, protocol.steps[i].generations - 1);
    else if (b.name === "more") protocol.steps[i].generations = Math.min(MAX_GENERATIONS, protocol.steps[i].generations + 1);
    else if (b.name === "remove") protocol.steps.splice(i, 1);
    else if (b.name === "add") {
      const last = protocol.steps[protocol.steps.length - 1];
      protocol.steps.push({ medium: last?.medium === "14N" ? "15N" : "14N", generations: 1 });
      rebuild();
      steps.querySelector<HTMLElement>(`[data-step="${protocol.steps.length - 1}"] select`)?.focus();
      schedule();
      return;
    } else return;
    rebuild({ step: i, name: b.name === "remove" ? "remove" : b.name });
    schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();

  form.addEventListener("input", onInput);
  form.addEventListener("change", onInput);
  form.addEventListener("click", onClick);
  form.addEventListener("submit", onSubmit);
  enableControls(figure);
  read();
  rebuild();
  draw();
  return () => {
    form.removeEventListener("input", onInput);
    form.removeEventListener("change", onInput);
    form.removeEventListener("click", onClick);
    form.removeEventListener("submit", onSubmit);
    cancel();
  };
}
