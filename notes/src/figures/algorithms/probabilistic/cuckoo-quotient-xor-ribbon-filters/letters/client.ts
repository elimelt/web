// Browser side: pressing a letter turns it over. A finished setting of the six
// words is announced to the page, so that the next figure can ask it.

import { define, enable, part } from "#lib/figure.ts";
import { WORDS, ones, right, setting } from "./model.ts";
import { buttonsHtml, countsHtml, rowsHtml, statusText, view } from "./render.ts";

define("filter-letters", (root) => {
  let kind = root.dataset.kind!;
  let v = view(kind);
  let at = setting(root.dataset.start ?? "");

  const draw = () => {
    for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-letter]")) {
      const c = b.dataset.letter!;
      b.setAttribute("aria-pressed", String(at[c] === 1));
      b.lastChild!.textContent = String(at[c]);
    }
    part(root, "rows").innerHTML = rowsHtml(v, at);
    part(root, "status").textContent = statusText(v, at);
    part(root, "status").classList.toggle("fl-done", v.words.every((w) => right(w, at)));
    if (WORDS.every((w) => right(w, at))) document.dispatchEvent(new CustomEvent("filter-letters", { detail: ones(at) }));
  };
  const setUp = () => {
    v = view(kind);
    part(root, "buttons").innerHTML = buttonsHtml(v, at, true);
    part(root, "counts").innerHTML = countsHtml(v);
    for (const b of root.querySelectorAll<HTMLElement>("[data-word]")) b.setAttribute("aria-pressed", String(b.dataset.word === kind));
    draw();
  };

  enable(root);
  setUp();
  root.addEventListener("click", (event) => {
    const pressed = (event.target as Element).closest<HTMLElement>("[data-letter], [data-word]");
    if (pressed?.dataset.word) {
      kind = pressed.dataset.word;
      setUp();
    }
    const c = pressed?.dataset.letter;
    if (!c) return;
    at = { ...at, [c]: at[c] ? 0 : 1 };
    draw();
  });
  return {
    /** "not" or "oar" for the seventh word, "=goru" for a setting, or both: "not=goru". */
    apply(state) {
      const [k, on] = state.split("=");
      if (k) kind = k;
      if (on !== undefined) at = setting(on);
      setUp();
    },
  };
});
