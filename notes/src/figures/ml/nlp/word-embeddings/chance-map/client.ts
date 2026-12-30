// Browser side: the word, the ranking and the least count redraw the map.
// Pointing at the map names the nearest dot.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { count } from "#lib/format.ts";
import { fetchBytes, whenNear } from "../fetch.ts";
import { type By, type Row, decode } from "./model.ts";
import { MARKS, START, type State, expected, list, map, px, py } from "./render.ts";

define("chance-map", (root) => {
  const s: State = { ...START };
  let rows: Row[] | null = null;
  const area = part(root, "map");
  const tip = part(root, "tip");
  const slider = part<HTMLInputElement>(root, "mark");

  const draw = eachFrame(() => {
    root.querySelector<HTMLInputElement>(`[name="cm-row"][value="${s.row}"]`)!.checked = true;
    root.querySelector<HTMLInputElement>(`[name="cm-by"][value="${s.by}"]`)!.checked = true;
    slider.value = String(s.mark);
    slider.setAttribute("aria-valuetext", String(MARKS[s.mark]));
    part<HTMLOutputElement>(root, "least").value = String(MARKS[s.mark]);
    tip.hidden = true;
    if (!rows) return;
    area.innerHTML = map(rows[s.row], s);
    part(root, "list").innerHTML = list(rows[s.row], s);
  });

  whenNear(root, () => {
    fetchBytes(root.dataset.src!).then((bytes) => {
      rows = decode(bytes);
      enable(root);
      draw();
    }, () => {
      // Without the data the drawn figure stays, with its controls off.
    });
  });

  root.addEventListener("input", (ev) => {
    const el = ev.target as HTMLInputElement;
    if (el.name === "cm-row") s.row = Number(el.value);
    if (el.name === "cm-by") s.by = el.value as By;
    if (el.name === "mark") s.mark = Number(el.value);
    draw();
  });

  const point = (ev: PointerEvent) => {
    if (!rows) return;
    const box = area.getBoundingClientRect();
    const [x, y] = [ev.clientX - box.left, ev.clientY - box.top];
    let best = 12;
    let at = null;
    for (const e of rows[s.row].entries) {
      const far = Math.hypot((px(e.chance) * box.width) / 100 - x, (py(e.met) * box.height) / 100 - y);
      if (far < best) [best, at] = [far, e];
    }
    tip.hidden = !at;
    if (!at) return;
    tip.textContent = `${at.word}: observed ${count(at.met)}, expected ${expected(at.chance)}`;
    tip.style.left = `${px(at.chance)}%`;
    tip.style.top = `${py(at.met)}%`;
    tip.classList.toggle("cm-flip", px(at.chance) > 55);
  };
  area.addEventListener("pointermove", point);
  area.addEventListener("pointerdown", point);
  area.addEventListener("pointerleave", () => {
    tip.hidden = true;
  });

  return {
    // "oil pmi 20": a word, a ranking and the least count.
    apply(state) {
      const [word, by, least] = state.split(" ");
      const names = [...root.querySelectorAll<HTMLInputElement>('[name="cm-row"]')].map((i) => i.nextElementSibling!.textContent);
      s.row = Math.max(0, names.indexOf(word));
      s.by = by as By;
      s.mark = Math.max(0, MARKS.indexOf(Number(least)));
      draw();
    },
  };
});
