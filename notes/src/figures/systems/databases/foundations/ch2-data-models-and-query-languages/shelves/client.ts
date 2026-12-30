import { define, enable, part } from "#lib/figure.ts";
import { TASKS, arrange, type State } from "./model.ts";
import { START, says, shelvesHtml, tally } from "./render.ts";

define("dm-shelves", (root) => {
  const state: State = { ...START };
  // Radio names are shared by the whole page, so a second copy needs its own.
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  const draw = () => {
    for (const r of radios) r.checked = state[r.name as keyof State] === r.value;
    for (const t of TASKS) root.querySelector(`[data-count="${t.id}"]`)!.textContent = tally(arrange({ ...state, task: t.id }));
    const o = arrange(state);
    part(root, "shelves").innerHTML = shelvesHtml(o);
    part(root, "says").textContent = says(state, o);
  };
  enable(root);
  root.addEventListener("change", (event) => {
    const r = event.target as HTMLInputElement;
    Object.assign(state, { [r.name]: r.value });
    draw();
  });
  return {
    /** "inside apart show": orders, groups, task. */
    apply(to) {
      const [orders, groups, task] = to.split(" ");
      Object.assign(state, { orders, groups, task });
      draw();
    },
  };
});
