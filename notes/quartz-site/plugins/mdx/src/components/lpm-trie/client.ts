// Browser side of the longest-prefix-match figure: a typed or preset address
// starts a new lookup at step 0; the slider and the Step button walk it.

import { enableControls, lookup as parts } from "../../shared/dom";
import { parseIPv4, PRESETS } from "./model";
import { bitsHtml, explain, invalidText, makeModel, resultHtml, run, stepText, treeHtml } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lt");
  if (!figure) return () => {};
  const { part, input, output, button } = parts(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="preset"]');
  if (!select) return () => {};
  const addr = input("addr");
  const slider = input("step");
  const out = output("stepout");
  const next = button("next");
  const m = makeModel();
  let L = run(m, parseIPv4(addr.value) ?? parseIPv4(PRESETS[0].addr)!);
  let step = 0;
  let invalid = false;

  // An invalid address dims the walk, which still belongs to the last valid one.
  const setInvalid = (v: boolean) => {
    invalid = v;
    if (v) addr.setAttribute("aria-invalid", "true");
    else addr.removeAttribute("aria-invalid");
    figure.classList.toggle("lt-stale", v);
  };

  const draw = () => {
    const n = L.steps.length;
    slider.max = String(n);
    slider.value = String(step);
    const t = stepText(L, step);
    out.textContent = t;
    slider.setAttribute("aria-valuetext", `step ${t}`);
    part("bits").innerHTML = bitsHtml(m, L, step);
    part("tree").innerHTML = treeHtml(m, L, step);
    part("explain").textContent = invalid ? invalidText(L) : explain(m, L, step);
    part("result").innerHTML = resultHtml(m, L, step);
    next.textContent = step >= n ? "Restart" : "Step";
  };

  const start = (a: number) => {
    L = run(m, a);
    step = 0;
    draw();
  };

  const onSelect = () => {
    const p = PRESETS.find((x) => x.key === select.value);
    if (!p) return;
    addr.value = p.addr;
    setInvalid(false);
    start(parseIPv4(p.addr)!);
  };
  // While typing, a lookup starts as soon as the text is a valid address; an
  // invalid address is flagged only on Enter or when the field loses focus.
  const onAddr = (e?: Event) => {
    const a = parseIPv4(addr.value);
    if (a === null) {
      if ((!e || e.type !== "input") && !invalid) {
        setInvalid(true);
        draw();
      }
      return;
    }
    const was = invalid;
    setInvalid(false);
    select.value = PRESETS.find((p) => parseIPv4(p.addr) === a)?.key ?? "typed";
    if (a !== L.addr) start(a);
    else if (was) draw();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter") onAddr(e);
  };
  const onSlide = () => {
    step = Number(slider.value);
    draw();
  };
  const onNext = () => {
    step = step >= L.steps.length ? 0 : step + 1;
    draw();
  };

  select.addEventListener("change", onSelect);
  addr.addEventListener("change", onAddr);
  addr.addEventListener("input", onAddr);
  addr.addEventListener("keydown", onKey);
  slider.addEventListener("input", onSlide);
  next.addEventListener("click", onNext);
  enableControls(figure);
  draw();
  return () => {
    select.removeEventListener("change", onSelect);
    addr.removeEventListener("change", onAddr);
    addr.removeEventListener("input", onAddr);
    addr.removeEventListener("keydown", onKey);
    slider.removeEventListener("input", onSlide);
    next.removeEventListener("click", onNext);
  };
}
