import { define, part } from "#lib/figure.ts";
import { chart, parse, type State } from "./model.ts";
import { draw, readout } from "./render.ts";

define("rw-chart", (root) => {
  const form = root.querySelector("form")!;
  for (const f of form.querySelectorAll("fieldset")) f.disabled = false;
  const pick = (name: string, value: number) => {
    for (const el of form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)) el.checked = Number(el.value) === value;
  };
  const read = (name: string) => Number(form.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)!.value);
  const show = () => {
    const state = { place: read("place"), front: read("front"), mem: read("mem") } as State;
    part(root, "chart").innerHTML = draw(state);
    part(root, "readout").textContent = readout(chart(state));
  };
  form.addEventListener("change", show);
  form.addEventListener("submit", (event) => event.preventDefault());
  return {
    apply(words) {
      for (const [name, value] of Object.entries(parse(words))) pick(name, value);
      show();
    },
    target: () => part(root, "chart"),
  };
});
