import { define, enable, part } from "#lib/figure.ts";
import { address, bitOf, flipBit, flipInput, named, START, TABLES, type Table } from "../model.ts";
import { digitOf, initHtml, inputText, readsHtml, usedText } from "./render.ts";

define("fpga-lookup", (root) => {
  let t: Table = START;
  const all = (name: string) => [...root.querySelectorAll<HTMLElement>(`[data-${name}]`)];
  const [rows, inputs, digits, presets] = ["bit", "input", "digit", "preset"].map(all);
  const draw = () => {
    for (const el of rows) {
      const n = Number(el.dataset.bit);
      el.classList.toggle("on", n === t.at);
      el.setAttribute("aria-label", `Row ${address(n)} holds ${bitOf(t.init, n)}`);
      el.lastElementChild!.textContent = String(bitOf(t.init, n));
    }
    for (const el of inputs) {
      const i = Number(el.dataset.input);
      el.textContent = inputText(t, i);
      el.setAttribute("aria-pressed", String(bitOf(t.at, i) === 1));
    }
    for (const el of digits) el.textContent = digitOf(t, Number(el.dataset.digit));
    for (const el of presets) el.setAttribute("aria-pressed", String(t.init === TABLES[el.dataset.preset!]));
    part(root, "reads").innerHTML = readsHtml(t);
    part(root, "init").innerHTML = initHtml(t);
    part(root, "used").textContent = usedText(t);
  };
  root.addEventListener("click", (event) => {
    const data = (event.target as Element).closest<HTMLElement>("button")?.dataset;
    if (!data) return;
    if (data.bit) t = flipBit(t, Number(data.bit));
    else if (data.input) t = flipInput(t, Number(data.input));
    else if (data.preset) t = named(data.preset, t);
    draw();
  });
  enable(root);
  return {
    apply(state) {
      t = named(state, t);
      draw();
    },
  };
});
