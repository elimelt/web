// Browser side: choosing a note, a way of comparing or a kind of vector
// redraws the ten rows; the ones that stay slide to their new places. Pointing
// at a strip names the nearest mark.

import { define, enable, part } from "#lib/figure.ts";
import { IDS, START, TITLES, listedBy, nearest, type Score, type Vectors } from "./model.ts";
import { listHtml } from "./render.ts";

define("missing-two-lists", (root) => {
  const list = part(root, "list");
  const pick = part<HTMLSelectElement>(root, "note");
  let note = START;
  const chosen = (name: string) => root.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)!.value;
  const set = (name: string, value: string) => {
    root.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!.checked = true;
  };
  const tops = () => new Map([...list.children].map((el) => [(el as HTMLElement).dataset.note, el.getBoundingClientRect().top]));

  const draw = () => {
    const before = tops();
    pick.value = String(note);
    list.innerHTML = listHtml(note, chosen("vectors") as Vectors, chosen("score") as Score, true);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const el of list.children) {
      const was = before.get((el as HTMLElement).dataset.note);
      const now = el.getBoundingClientRect().top;
      const from = was === undefined ? { opacity: 0 } : { transform: `translateY(${was - now}px)` };
      if (was !== now) el.animate?.([from, {}], { duration: 350, easing: "ease-out" });
    }
  };

  const name = part(root, "name");
  const hint = "Point at or tap a mark to see its note.";
  const say = (event: PointerEvent) => {
    const strip = (event.target as Element).closest<HTMLElement>(".tl-strip");
    if (!strip) return;
    const box = strip.getBoundingClientRect();
    const by = listedBy(chosen("vectors") as Vectors, chosen("score") as Score)[Number(strip.closest<HTMLElement>("li")!.dataset.note)];
    name.textContent = `Marked note: ${TITLES[nearest(by, (event.clientX - box.left) / box.width)]}.`;
  };
  name.textContent = hint;
  list.addEventListener("pointermove", say);
  list.addEventListener("pointerdown", say);

  enable(root);
  pick.disabled = false;
  draw();
  root.addEventListener("change", () => {
    note = Number(pick.value);
    draw();
  });
  list.addEventListener("click", (event) => {
    const el = (event.target as Element).closest(".tl-title")?.closest<HTMLElement>("li");
    if (!el) return;
    note = Number(el.dataset.note);
    draw();
    pick.focus({ preventScroll: true });
  });
  return {
    /** "path-of-a-note vectors score" */
    apply(state) {
      const [id, vectors, score] = state.split(" ");
      note = IDS.indexOf(id);
      set("vectors", vectors);
      set("score", score);
      draw();
    },
  };
});
