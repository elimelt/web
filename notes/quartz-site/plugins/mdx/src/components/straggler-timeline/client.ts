// Browser side of the straggler timeline. The reader selects a running task
// on the timeline and then an idle worker's lane to launch a copy there;
// Continue runs the job to the next time a worker falls idle. The job is
// replayed from the start after every choice, so the copies run through the
// same simulator as the policies. When it ends, the table's radios show any
// policy's run on the same timeline.

import { enableControls, frameScheduler } from "../../shared/dom";
import { play, type Manual, type Play } from "./model";
import { compare, compute, config, freshManual, lanesFor, NARROW_PX, prompt, viewChart, W, W_NARROW, type View } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.sgt");
  if (!figure) return () => {};
  const cfg = config({ scenario: figure.dataset.scenario, seed: figure.dataset.seed, budget: figure.dataset.budget });
  const c = compute(cfg);
  const chartEl = figure.querySelector<HTMLElement>('[data-part="chart"]')!;
  const promptEl = figure.querySelector<HTMLElement>('[data-part="prompt"]')!;
  const compareEl = figure.querySelector<HTMLElement>('[data-part="compare"]')!;
  const form = figure.querySelector<HTMLFormElement>("form.sgt-cmp")!;
  const button = (name: string) => figure.querySelector<HTMLButtonElement>(`button[name="${name}"]`)!;

  let manual: Manual = freshManual(cfg);
  let p: Play = play(c.setup, manual);
  let selected: number | null = null;
  let view: View = "you";
  let width = W;
  // What to focus after the next redraw, as a selector inside the figure.
  let focusNext: string | null = null;

  const draw = () => {
    width = chartEl.clientWidth > 0 && chartEl.clientWidth < NARROW_PX ? W_NARROW : W;
    chartEl.innerHTML = viewChart(c, p, view, width, true, selected);
    promptEl.textContent = prompt(c, p, cfg.budget, selected);
    compareEl.innerHTML = compare(c, p, view, p.result !== null);
    button("go").disabled = button("finish").disabled = p.result !== null;
    button("restart").disabled = manual.choices.size === 0 && manual.committed.size === 0 && manual.pause;
    if (focusNext) {
      const el = figure.querySelector<HTMLElement | SVGElement>(focusNext);
      const fallback = p.result ? figure.querySelector<HTMLInputElement>('input[name="view"]') : button("go");
      ((el && !(el as HTMLButtonElement).disabled ? el : fallback) as HTMLElement | null)?.focus();
      focusNext = null;
    }
  };
  const sched = frameScheduler(draw);
  const rerun = () => {
    p = play(c.setup, manual);
    selected = null;
    view = "you";
  };

  const place = (task: number, lane: number) => {
    const list = manual.choices.get(p.now) ?? [];
    manual.choices.set(p.now, [...list, [task, lane]]);
    rerun();
    focusNext = '[data-task]';
  };

  const pickTask = (task: number) => {
    if (selected === task) {
      selected = null;
      focusNext = `[data-task="${task}"]`;
      return;
    }
    const lanes = lanesFor(p, task);
    if (lanes.length === 1) place(task, lanes[0]);
    else if (lanes.length > 1) {
      selected = task;
      focusNext = "[data-lane]";
    }
  };

  const activate = (target: Element): boolean => {
    const t = target.closest<SVGElement>("[data-task]");
    if (t) {
      pickTask(Number(t.dataset.task));
      return true;
    }
    const l = target.closest<SVGElement>("[data-lane]");
    if (l && selected !== null) {
      place(selected, Number(l.dataset.lane));
      return true;
    }
    return false;
  };

  const onClick = (event: Event) => {
    const target = event.target as Element;
    const b = target.closest<HTMLButtonElement>("button");
    if (b && !b.disabled) {
      if (b.name === "go") {
        manual.committed.add(p.now);
        rerun();
        focusNext = 'button[name="go"]';
      } else if (b.name === "finish") {
        manual.pause = false;
        rerun();
        focusNext = 'input[name="view"]';
      } else if (b.name === "restart") {
        manual = freshManual(cfg);
        rerun();
        focusNext = 'button[name="go"]';
      } else return;
      sched.schedule();
      return;
    }
    if (activate(target)) sched.schedule();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const target = event.target as Element;
    if (!target.closest?.("[data-task], [data-lane]")) return;
    event.preventDefault();
    if (activate(target)) sched.schedule();
  };
  const onChange = (event: Event) => {
    const input = event.target as HTMLInputElement;
    if (input.name !== "view") return;
    view = input.value as View;
    focusNext = `input[name="view"][value="${view}"]`;
    sched.schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();
  const ro = new ResizeObserver(() => {
    const want = chartEl.clientWidth > 0 && chartEl.clientWidth < NARROW_PX ? W_NARROW : W;
    if (want !== width) sched.schedule();
  });

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  form.addEventListener("change", onChange);
  form.addEventListener("submit", onSubmit);
  ro.observe(figure);
  enableControls(figure);
  draw();
  return () => {
    sched.cancel();
    ro.disconnect();
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    form.removeEventListener("change", onChange);
    form.removeEventListener("submit", onSubmit);
  };
}
