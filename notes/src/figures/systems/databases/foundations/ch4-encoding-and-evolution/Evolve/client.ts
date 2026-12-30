import { define, enable, part } from "../../../../../../lib/figure.ts";
import { type Field, type ReaderId } from "../model.ts";
import { OPENING, STATES, added, bytesHtml, fooledBy, gridHtml, rowsHtml, tallyHtml, type Pick, type Way } from "./render.ts";

define("schema-evolve", (root) => {
  let v2: Field[] = STATES.drop();
  let pick: Pick = OPENING;
  const fooled = new Set<string>(fooledBy(v2));
  const rows = part(root, "rows");
  const grid = part(root, "grid");
  const add = part<HTMLButtonElement>(root, "add");

  const draw = () => {
    for (const r of fooledBy(v2)) fooled.add(r);
    grid.innerHTML = gridHtml(v2, pick);
    part(root, "bytes").innerHTML = bytesHtml(v2, pick);
    const said = tallyHtml(fooled);
    const tally = part(root, "tally");
    if (tally.textContent !== said) tally.textContent = said;
  };
  const list = () => {
    rows.innerHTML = rowsHtml(v2);
    enable(rows);
    add.disabled = v2.filter((f) => f.added).length > 1;
    draw();
  };

  rows.addEventListener("input", (event) => {
    const el = event.target as HTMLInputElement;
    const id = el.closest("li")!.dataset.id;
    const value = el.value.trim();
    v2 = v2.map((f) => (f.id !== id ? f : el.name === "name" ? { ...f, name: value } : { ...f, number: /^\d+$/.test(value) ? Number(value) : NaN }));
    draw();
  });
  rows.addEventListener("click", (event) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    const id = b.closest("li")!.dataset.id;
    const i = v2.findIndex((f) => f.id === id);
    if (b.name === "delete") v2 = v2.filter((f) => f.id !== id);
    else if (i > 0) v2 = [...v2.slice(0, i - 1), v2[i], v2[i - 1], ...v2.slice(i + 1)];
    list();
    const next = b.name === "delete" ? rows.children[Math.min(i, v2.length - 1)] : rows.querySelector(`[data-id="${id}"]`);
    (next?.querySelector<HTMLElement>(`button[name="${b.name}"]`) ?? add).focus({ preventScroll: true });
  });
  add.addEventListener("click", () => {
    const first = !v2.some((f) => f.id === "new1");
    const number = Math.max(5, ...v2.map((f) => f.number || 0)) + 1;
    v2 = [...v2, added(first ? { number } : { id: "new2", name: "stars", number })];
    list();
  });
  part(root, "same").addEventListener("click", () => {
    v2 = STATES.same();
    list();
  });
  grid.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("button[data-reader]");
    if (!b) return;
    pick = { reader: b.dataset.reader as ReaderId, way: b.dataset.way as Way };
    draw();
    grid.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
  });
  enable(root);
  return {
    // "reuse-number proto newReadsOld": an edit, and the cell to open.
    apply(state) {
      const [edit, reader, way] = state.split(" ");
      v2 = STATES[edit]();
      if (reader) pick = { reader: reader as ReaderId, way: way as Way };
      list();
    },
  };
});
