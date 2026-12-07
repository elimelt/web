// Browser side of the page-walk figure: a preset or a typed address starts a
// new walk over the same rebuilt table; Step through reveals one level per
// press, then shows the whole walk again.

import { enableControls, lookup } from "../../shared/dom";
import { buildTables, hex, parseAddress, presets, walk, type Walk } from "./model";
import { bits, levels, result } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.pw");
  if (!figure) return () => {};
  const { part, input, button } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="preset"]');
  if (!select) return () => {};
  const addr = input("addr");
  const step = button("step");
  const tables = buildTables();
  const all = presets();
  let w: Walk = walk(tables, all.find((p) => p.key === select.value)?.va ?? 0n);
  let revealed = 4;
  let stepping = false;

  const draw = () => {
    part("bits").innerHTML = bits(w);
    const shown = stepping ? revealed : 4;
    part("levels").innerHTML = levels(w, shown);
    const r = result(w, shown);
    part("result").textContent = r.text;
    part("result").dataset.tone = r.tone;
    const walks = w.steps.length > 0;
    step.disabled = !walks;
    step.textContent = stepping && revealed < w.steps.length ? "Next level" : "Step through";
  };

  const start = (va: bigint) => {
    w = walk(tables, va);
    stepping = false;
    draw();
  };

  const onSelect = () => {
    const p = all.find((x) => x.key === select.value);
    if (!p) return;
    addr.value = hex(p.va);
    addr.removeAttribute("aria-invalid");
    start(p.va);
  };
  const onAddr = () => {
    const va = parseAddress(addr.value);
    if (va === null) {
      addr.setAttribute("aria-invalid", "true");
      return;
    }
    addr.removeAttribute("aria-invalid");
    select.value = all.find((p) => p.va === va)?.key ?? "typed";
    start(va);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter") onAddr();
  };
  const onStep = () => {
    if (!stepping || revealed >= w.steps.length) {
      stepping = true;
      revealed = 1;
    } else {
      revealed += 1;
    }
    draw();
  };

  select.addEventListener("change", onSelect);
  addr.addEventListener("change", onAddr);
  addr.addEventListener("keydown", onKey);
  step.addEventListener("click", onStep);
  enableControls(figure);
  draw();
  return () => {
    select.removeEventListener("change", onSelect);
    addr.removeEventListener("change", onAddr);
    addr.removeEventListener("keydown", onKey);
    step.removeEventListener("click", onStep);
  };
}
