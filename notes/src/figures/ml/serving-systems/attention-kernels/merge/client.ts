// Browser side of the cutting figure: drag a cut or move it with the arrow
// keys, add and remove cuts, or assign the keys to the pieces in turn.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { addCut, moveCut, run } from "./model.ts";
import { MOST, START, handleHtml, offText, outputHtml, rowOf, shareLabel, sharesHtml, stripHtml } from "./render.ts";
import data from "./row.json";

define("attn-cuts", (root) => {
  const row = rowOf(data);
  const n = row.keys;
  const strip = part(root, "strip");
  const cutsEl = part(root, "cuts");
  const deal = part<HTMLInputElement>(root, "deal");
  const less = part<HTMLButtonElement>(root, "less");
  const more = part<HTMLButtonElement>(root, "more");
  let cuts = [...START];
  let held = -1;

  const paint = () => {
    const o = run(row, cuts, deal.checked);
    part(root, "bars").innerHTML = stripHtml(row, cuts, deal.checked);
    part(root, "shares").innerHTML = sharesHtml(n, cuts, o.share, deal.checked);
    part(root, "heaviest").textContent = shareLabel(n, cuts, o.share, deal.checked);
    part(root, "plain").innerHTML = outputHtml(o.plain, row.ref);
    part(root, "merged").innerHTML = outputHtml(o.merged, row.ref);
    part(root, "plain-off").textContent = offText(o.plainOff);
    part(root, "merged-off").textContent = offText(o.mergedOff);
  };
  const soon = eachFrame(paint);

  /** Handles stay the same elements while they move, so a drag and the focus carry on. */
  const place = () => {
    if (cutsEl.children.length !== cuts.length || !cutsEl.querySelector("[tabindex]")) cutsEl.innerHTML = handleHtml(cuts, n, true);
    [...cutsEl.children].forEach((el, i) => {
      (el as HTMLElement).style.left = `${(100 * cuts[i]) / n}%`;
      el.setAttribute("aria-valuenow", String(cuts[i]));
      el.setAttribute("aria-valuetext", `after key ${cuts[i]}`);
    });
    strip.classList.toggle("ak-dealt", deal.checked);
    cutsEl.hidden = deal.checked;
    less.disabled = cuts.length < 2;
    more.disabled = cuts.length >= MOST;
  };
  const set = (next: number[]) => {
    cuts = next;
    place();
    soon();
  };

  cutsEl.addEventListener("pointerdown", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-cut]");
    if (!el || event.button) return;
    event.preventDefault();
    held = Number(el.dataset.cut);
    el.focus();
    el.setPointerCapture(event.pointerId);
  });
  cutsEl.addEventListener("pointermove", (event) => {
    if (held < 0) return;
    const box = strip.getBoundingClientRect();
    set(moveCut(cuts, held, ((event.clientX - box.left) / box.width) * n, n));
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) cutsEl.addEventListener(type, () => (held = -1));
  cutsEl.addEventListener("keydown", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-cut]");
    if (!el) return;
    const i = Number(el.dataset.cut);
    const to = { ArrowLeft: cuts[i] - 1, ArrowDown: cuts[i] - 1, ArrowRight: cuts[i] + 1, ArrowUp: cuts[i] + 1, PageDown: cuts[i] - 16, PageUp: cuts[i] + 16, Home: 0, End: n }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    set(moveCut(cuts, i, to, n));
  });
  less.addEventListener("click", () => set(cuts.slice(0, -1)));
  more.addEventListener("click", () => set(addCut(cuts, n)));
  deal.addEventListener("change", () => set(cuts));

  enable(root);
  place();
  return {
    /** "dealt", or the places of the cuts: "1", "64,128,192". */
    apply(state) {
      deal.checked = state === "dealt";
      set(state === "dealt" ? [...START] : state.split(",").map(Number));
    },
  };
});
