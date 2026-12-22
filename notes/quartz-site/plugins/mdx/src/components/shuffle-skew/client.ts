// Browser side of the shuffle skew figure: every edit to the sessions, the
// cap, the combiner or R reruns the job and redraws the map tasks, the
// reducer lanes and the readouts.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { parse, R_MAX, R_MIN, run, type Options, type Result } from "./model";
import { busiest, DEFAULTS, detail, lanes, longest, maps, overall, PRESETS } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.shuffle-skew");
  if (!figure) return () => {};
  const { part, output, button } = lookup(figure);
  const textarea = figure.querySelector<HTMLTextAreaElement>('textarea[name="sessions"]')!;
  const cap = figure.querySelector<HTMLSelectElement>('select[name="cap"]')!;
  const combiner = figure.querySelector<HTMLInputElement>('input[name="combiner"]')!;
  // Back and forward navigation can restore the controls' values, so start from them.
  const opts: Options = { ...DEFAULTS, cap: Number(cap.value) || 0, combiner: combiner.checked };
  let res: Result;
  let selected = -1;
  let dirty = true;

  const draw = () => {
    if (dirty) {
      res = run(parse(textarea.value), opts);
      dirty = false;
      if (selected < 0 || selected >= res.reducers.length) selected = busiest(res);
    }
    const focused = (document.activeElement as HTMLElement | null)?.closest?.(".ssk-lane") as HTMLButtonElement | null;
    const refocus = focused && figure.contains(focused) ? focused.value : null;
    part("maps").innerHTML = maps(res, opts.combiner);
    part("longest").innerHTML = longest(res, opts.cap);
    part("lanes").innerHTML = lanes(res, selected, true);
    part("overall").innerHTML = overall(res);
    part("detail").innerHTML = detail(res, selected);
    output("r").value = String(opts.reducers);
    button("fewer").disabled = opts.reducers <= R_MIN;
    button("more").disabled = opts.reducers >= R_MAX;
    if (refocus !== null) part("lanes").querySelector<HTMLButtonElement>(`button[value="${refocus}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);
  const rerun = () => {
    dirty = true;
    schedule();
  };

  const onInput = (event: Event) => {
    const target = event.target as HTMLElement;
    if (target === textarea) rerun();
    else if (target === cap) {
      opts.cap = Number(cap.value) || 0;
      rerun();
    } else if (target === combiner) {
      opts.combiner = combiner.checked;
      rerun();
    }
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "preset") {
      textarea.value = PRESETS[b.value] ?? textarea.value;
      selected = -1;
      rerun();
    } else if (b.name === "fewer" || b.name === "more") {
      opts.reducers = Math.max(R_MIN, Math.min(R_MAX, opts.reducers + (b.name === "more" ? 1 : -1)));
      selected = -1;
      rerun();
    } else if (b.name === "reducer") {
      selected = Number(b.value);
      schedule();
    }
  };

  figure.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();

  return () => {
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
    cancel();
  };
}
