// Browser side: tap a place to add a replica, press a row to lose its place.

import { define, eachFrame, part } from "../../../../../../lib/figure.ts";
import { OPENING, add, parse, remove } from "./model.ts";
import { countHtml, mapHtml, options, rowsHtml, sumHtml } from "./render.ts";

define("time-map", (root) => {
  const map = part(root, "map") as unknown as SVGSVGElement;
  const client = part<HTMLSelectElement>(root, "client");
  const leader = part<HTMLSelectElement>(root, "leader");
  const rows = part(root, "rows");
  let group = parse(OPENING);
  let lost = -1;

  // Elements of the map are kept and moved, so that they glide when the leader changes.
  const redraw = () => {
    const next = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    next.innerHTML = mapHtml(group, lost);
    const old = new Map([...map.querySelectorAll<SVGGElement>("[data-place]")].map((el) => [el.dataset.place, el]));
    for (const el of next.querySelectorAll<SVGGElement>("[data-place]")) {
      const was = old.get(el.dataset.place)!;
      was.innerHTML = el.innerHTML;
      was.setAttribute("class", el.getAttribute("class")!);
      was.setAttribute("aria-label", el.getAttribute("aria-label")!);
      was.style.transform = el.style.transform;
    }
    const first = map.querySelector("[data-place]")!;
    for (const el of [...map.children]) if (!(el as SVGElement).dataset.place) el.remove();
    let after = false;
    for (const el of [...next.children]) {
      if ((el as SVGElement).dataset.place) after = true;
      else if (after) map.append(el);
      else map.insertBefore(el, first);
    }
  };
  const draw = eachFrame(() => {
    if (lost >= 0 && !group.count[lost]) lost = -1;
    redraw();
    part(root, "sum").innerHTML = sumHtml(group, lost);
    part(root, "count").innerHTML = countHtml(group);
    client.innerHTML = options(group, "client");
    leader.innerHTML = options(group, "leader");
    const held = document.activeElement instanceof HTMLElement && rows.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
    rows.innerHTML = rowsHtml(group, lost);
    if (held) (rows.querySelector<HTMLElement>(held.lose ? `[data-lose="${held.lose}"]` : `[data-less="${held.less}"]`) ?? rows.querySelector<HTMLElement>("button"))?.focus();
  });

  const press = (event: Event) => {
    const el = (event.target as Element).closest<SVGGElement>("[data-place]");
    if (!el) return;
    event.preventDefault();
    group = add(group, Number(el.dataset.place));
    lost = -1;
    draw();
  };
  map.addEventListener("click", press);
  map.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") press(event);
  });
  rows.addEventListener("click", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("button");
    if (!el) return;
    if (el.dataset.less) group = remove(group, Number(el.dataset.less));
    else lost = lost === Number(el.dataset.lose) ? -1 : Number(el.dataset.lose);
    if (el.dataset.less) lost = -1;
    draw();
  });
  client.addEventListener("change", () => {
    group = { ...group, client: Number(client.value) };
    draw();
  });
  leader.addEventListener("change", () => {
    group = { ...group, leader: Number(leader.value) };
    lost = -1;
    draw();
  });
  client.disabled = leader.disabled = false;
  draw();
  return {
    /** A group as parse() reads it, and after "!" the place it loses. */
    apply(state) {
      const [who, gone] = state.split("!");
      group = parse(who);
      lost = gone ? parse(`${gone.trim()}; leader ${gone.trim()}; from ${gone.trim()}`).leader : -1;
      draw();
    },
    target: () => map,
  };
});
