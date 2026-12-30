// Browser side: a radio, or a phrase in the text, chooses where the change is made.
import { define, enable, part } from "#lib/figure.ts";
import { STORY, isPlace, type Place } from "./model.ts";
import { rows } from "./render.ts";

define("rb-custody", (root) => {
  const list = part(root, "rows");
  const story = part(root, "story");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const show = (p: Place) => {
    list.innerHTML = rows(p);
    story.textContent = STORY[p];
    for (const r of radios) r.checked = r.value === p;
  };
  enable(root);
  for (const r of radios) r.addEventListener("change", () => show(r.value as Place));
  return { apply: (state) => { if (isPlace(state)) show(state); } };
});
