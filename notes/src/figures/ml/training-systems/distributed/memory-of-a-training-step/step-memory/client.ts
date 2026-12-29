// Browser side: the batch and the form of Adam pick a recording. Peaks already
// looked at stay on the plot, so the reader sees where they fall.

import { define, enable, part } from "#lib/figure.ts";
import { START, type Kind, type State } from "./model.ts";
import { aliveHtml, areas, marksHtml, says } from "./render.ts";

define("step-memory", (root) => {
  const state: State = { ...START };
  const seen: Record<Kind, Set<number>> = { loop: new Set([START.batch]), foreach: new Set(), fused: new Set() };
  const radio = (name: string, value: string | number) => root.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!;

  const draw = () => {
    seen[state.kind].add(state.batch);
    radio("sm-batch", state.batch).checked = true;
    radio("sm-kind", state.kind).checked = true;
    part(root, "areas").innerHTML = areas(state);
    part(root, "marks").innerHTML = marksHtml(state, [...seen[state.kind]]);
    part(root, "alive").innerHTML = aliveHtml(state);
    part(root, "says").innerHTML = says(state);
  };

  enable(root);
  draw();
  root.addEventListener("change", (event) => {
    const el = event.target as HTMLInputElement;
    if (el.name === "sm-batch") state.batch = Number(el.value);
    else state.kind = el.value as Kind;
    draw();
  });
  return {
    /** "4 loop": a batch size and a form of Adam. */
    apply(to) {
      const [batch, kind = "loop"] = to.split(" ");
      state.batch = Number(batch);
      state.kind = kind as Kind;
      draw();
    },
  };
});
