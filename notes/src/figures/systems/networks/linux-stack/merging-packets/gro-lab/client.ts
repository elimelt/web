// Drag a packet or the batch's end, or move it with the arrow keys; the three
// boxes change the packet touched last.

import { define, enable, part } from "#lib/figure.ts";
import { move, read, type Row, type Tile } from "./row.ts";
import { barsHtml, CHOSEN, chosenHtml, countHtml, OPENING, rowHtml, spoken } from "./render.ts";

define("gro-lab", (root) => {
  const list = part(root, "row");
  const boxes = (["other", "half", "push"] as const).map((name) => part<HTMLInputElement>(root, name));
  let row: Row = read(OPENING);
  let chosen = CHOSEN;
  let dragging: string | null = null;

  const idOf = (t: Row[number]) => (t === "end" ? "end" : String(t.sent));
  const place = (id: string) => row.findIndex((t) => idOf(t) === id);
  const tile = () => row.find((t): t is Tile => t !== "end" && t.sent === chosen)!;

  const draw = (focus?: string) => {
    list.innerHTML = rowHtml(row, chosen, true);
    if (dragging) list.querySelector(`[data-id="${dragging}"]`)?.classList.add("gl-held");
    part(root, "bars").innerHTML = barsHtml(row, chosen);
    part(root, "count").innerHTML = countHtml(row);
    part(root, "chosen").innerHTML = chosenHtml(row, chosen);
    part(root, "say").textContent = spoken(row);
    for (const b of boxes) b.checked = tile()[b.name as "other" | "half" | "push"];
    if (focus) list.querySelector<HTMLElement>(`[data-id="${focus}"]`)?.focus({ preventScroll: true });
  };
  const item = (event: Event) => (event.target as Element).closest<HTMLElement>("[data-id]")?.dataset.id;
  const choose = (id: string) => {
    if (id !== "end") chosen = Number(id);
  };

  list.addEventListener("pointerdown", (event) => {
    const id = item(event);
    if (!id || event.button) return;
    event.preventDefault();
    dragging = id;
    choose(id);
    list.setPointerCapture(event.pointerId);
    draw(id);
  });
  list.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const r = list.getBoundingClientRect();
    if (!r.width) return;
    const to = Math.max(0, Math.min(row.length - 1, Math.floor(((event.clientX - r.left) / r.width) * row.length)));
    const from = place(dragging);
    if (to === from) return;
    row = move(row, from, to);
    draw(dragging);
  });
  const drop = () => {
    const id = dragging;
    dragging = null;
    if (id) draw(id);
  };
  list.addEventListener("pointerup", drop);
  list.addEventListener("pointercancel", drop);
  // A keyboard press arrives as a click with no pointer before it.
  list.addEventListener("click", (event) => {
    const id = item(event);
    if (!id) return;
    choose(id);
    draw(id);
  });
  list.addEventListener("keydown", (event) => {
    const id = item(event);
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!id || !step) return;
    event.preventDefault();
    choose(id);
    const from = place(id);
    row = move(row, from, Math.max(0, Math.min(row.length - 1, from + step)));
    draw(id);
  });
  for (const b of boxes) {
    b.addEventListener("change", () => {
      tile()[b.name as "other" | "half" | "push"] = b.checked;
      draw();
    });
  }

  enable(root);
  draw();
  return {
    /** A row as row.ts reads it; the packet marked with * is the chosen one. */
    apply(state) {
      const star = state.split(" ").find((word) => word.endsWith("*"));
      if (star) chosen = parseInt(star);
      row = read(state.replace("*", ""));
      draw();
    },
  };
});
