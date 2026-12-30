import { define, enable, part } from "#lib/figure.ts";
import { AFTER, WAYS, type Arrival, type Restore } from "./model.ts";
import { START, code, entered, lane, sentence } from "./render.ts";

define("virt-five-ways", (root) => {
  let { restore, arrives } = START;
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

  const draw = () => {
    for (const r of radios) r.checked = r.value === (r.name === "vf-restore" ? restore : String(arrives ?? "none"));
    part(root, "code").innerHTML = code(restore);
    for (const w of WAYS) {
      root.querySelector(`[data-lane="${w}"]`)!.innerHTML = lane(w, restore, arrives);
      root.querySelector(`[data-sum="${w}"]`)!.textContent = entered(w, restore, arrives);
    }
    part(root, "say").textContent = sentence(restore, arrives);
  };
  const arrival = (v: string): Arrival => (v === "none" ? null : Number(v));

  enable(root);
  root.addEventListener("change", (e) => {
    const r = e.target as HTMLInputElement;
    if (r.name === "vf-restore") restore = r.value as Restore;
    else arrives = arrival(r.value);
    draw();
  });
  // A press anywhere in the lanes moves the arrival to the nearest gap.
  root.addEventListener("click", (e) => {
    const body = (e.target as Element).closest<HTMLElement>("[data-lane]");
    if (!body) return;
    const box = body.getBoundingClientRect();
    arrives = Math.max(0, Math.min(AFTER, Math.round(((e.clientY - box.top) / box.height) * (AFTER + 1))));
    draw();
  });

  return {
    /** "3 popf": the arrival, then the restoring instruction. */
    apply(state) {
      const [a, r] = state.split(" ");
      arrives = arrival(a);
      restore = r as Restore;
      draw();
    },
    target: () => root.querySelector(".vf-board"),
  };
});
