// Browser side of the backpropagation stepper. The page already holds step 0;
// this enables the controls and recomputes the forward and backward pass after
// every step, flower change or edit.

import { frameScheduler, lookup } from "../../shared/dom";
import { num } from "../../shared/format";
import { LAST, compute, getParam, isParam, setParam, shownAt, trained, type ParamId, type Params } from "./model";
import { check, diagram, headline, progress, sizer, startFlower, startParam } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.bk");
  if (!figure) return () => {};
  const { part, button, input, output } = lookup(figure);
  const flowerSel = figure.querySelector<HTMLSelectElement>('select[name="flower"]')!;
  const paramSel = figure.querySelector<HTMLSelectElement>('select[name="param"]')!;
  const slider = input("pval");
  const shown = output("pval");

  let flower = startFlower(figure.dataset.flower);
  let sel: ParamId = startParam(figure.dataset.param);
  let P: Params = trained(flower);
  let k = 0;
  let sized: Params | null = null;

  const syncSlider = () => {
    const v = getParam(P, sel);
    slider.value = v.toFixed(2);
    shown.textContent = num(v, 2);
    slider.setAttribute("aria-valuetext", num(v, 2));
  };

  const draw = () => {
    const pass = compute(P);
    const sh = shownAt(k);
    if (sized !== P) {
      part("sizer").innerHTML = sizer(P, pass);
      sized = P;
    }
    part("svg").innerHTML = diagram(P, pass, sh, sel);
    part("headline").textContent = headline(P, pass, sh);
    part("progress").textContent = progress(sh);
    part("check").innerHTML = check(P, pass, sh, sel);
    const active = document.activeElement;
    button("reset").disabled = k === 0;
    button("back").disabled = k === 0;
    button("step").disabled = k === LAST;
    button("end").disabled = k === LAST;
    if (active instanceof HTMLButtonElement && active.disabled) (k === 0 ? button("step") : button("reset")).focus();
  };
  const sched = frameScheduler(draw);

  const select = (id: ParamId) => {
    sel = id;
    paramSel.value = id;
    figure.dataset.param = id;
    syncSlider();
    sched.schedule();
  };

  const onClick = (event: Event) => {
    const target = event.target as Element;
    const b = target.closest<HTMLButtonElement>("button");
    if (b && figure.contains(b)) {
      if (b.disabled) return;
      if (b.name === "step") k = Math.min(LAST, k + 1);
      else if (b.name === "back") k = Math.max(0, k - 1);
      else if (b.name === "reset") k = 0;
      else if (b.name === "end") k = LAST;
      else if (b.name === "restore") {
        P = trained(flower);
        syncSlider();
      } else return;
      sched.schedule();
      return;
    }
    const hit = target.closest<SVGElement>("[data-param]");
    const id = hit?.getAttribute("data-param");
    if (hit && figure.contains(hit) && id && isParam(id)) select(id);
  };
  const onFlower = () => {
    flower = startFlower(flowerSel.value);
    const fresh = trained(flower);
    P = { ...P, x: fresh.x, y: fresh.y };
    figure.dataset.flower = String(flower);
    syncSlider();
    sched.schedule();
  };
  const onParam = () => {
    if (isParam(paramSel.value)) select(paramSel.value);
  };
  const onSlide = () => {
    const v = Number(slider.value);
    P = setParam(P, sel, v);
    shown.textContent = num(v, 2);
    slider.setAttribute("aria-valuetext", num(v, 2));
    sched.schedule();
  };

  figure.addEventListener("click", onClick);
  flowerSel.addEventListener("change", onFlower);
  paramSel.addEventListener("change", onParam);
  slider.addEventListener("input", onSlide);
  for (const c of figure.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>("input, button, select")) c.disabled = false;
  draw();

  return () => {
    figure.removeEventListener("click", onClick);
    flowerSel.removeEventListener("change", onFlower);
    paramSel.removeEventListener("change", onParam);
    slider.removeEventListener("input", onSlide);
    sched.cancel();
  };
}
